import {HttpException} from '@nestjs/common'
import {AssetAreaService} from 'src/asset/area'
import {AssetConceptPointService} from 'src/asset/concept-point'
import {AssetContractPointService} from 'src/asset/contract-point'
import {AssetCustomerTypeService} from 'src/asset/customer-type'
import {AssetNonTpaPointService} from 'src/asset/non-tpa-point'
import {AssetZoneService} from 'src/asset/zone'
import {AllocationModeService} from 'src/allocation-mode/allocation-mode.service'
import {ParameterAnnouncementService} from 'src/parameter/announcement'
import {ParameterBookingTemplateService} from 'src/parameter/booking-template'
import {ParameterCapacityPublicationRemarkService} from 'src/parameter/capacity-publication-remark'
import {ParameterCheckingConditionService} from 'src/parameter/checking-condition'
import {ParameterConfigModeZoneBaseInventoryService} from 'src/parameter/config-mode-zone-base-inventory'
import {ParameterEmailGroupForEventService} from 'src/parameter/email-group-for-event'
import {ParameterNominationDeadlineService} from 'src/parameter/nomination-deadline'
import {ParameterPlanningDeadlineService} from 'src/parameter/planning-deadline'
import {ParameterSystemParameterService} from 'src/parameter/system-parameter'
import {ParameterTermAndConditionService} from 'src/parameter/term-and-condition'
import {PlanningFileSubmissionTemplateService} from 'src/planning-file-submission-template/planning-file-submission-template.service'
import {shouldAddOldPointToEndDateArray, shouldBlockNewPeriod} from 'src/common/utils/asset.util'

const openRow = {id: 4, start_date: new Date('2020-01-01T00:00:00.000Z'), end_date: null}
const closedOverlap = {
  id: 8,
  start_date: new Date('2020-01-01T00:00:00.000Z'),
  end_date: new Date('2027-01-01T00:00:00.000Z')
}
const start = '2026-06-01'

function mockPrisma(model: string, rows: any[]) {
  const txModel = {
    updateMany: jest.fn().mockResolvedValue({count: 1}),
    create: jest.fn().mockResolvedValue({
      id: 99,
      contract_point: 'CP1',
      area: {name: 'A'},
      zone: {name: 'Z'}
    }),
    update: jest.fn().mockResolvedValue({id: 99, area: {name: 'A'}, zone: {name: 'Z'}, contract_point: 'CP1'})
  }
  const modelApi = {
    findMany: jest.fn().mockResolvedValue(rows),
    findFirst: jest.fn().mockResolvedValue(null),
    findUnique: jest.fn().mockResolvedValue({id: 1, name: 'NORTH'}),
    create: jest.fn().mockResolvedValue({id: 99}),
    updateMany: jest.fn().mockResolvedValue({count: 0})
  }
  const prisma: any = {
    $transaction: jest.fn(async (fn: any) => fn({[model]: txModel})),
    [model]: modelApi,
    zone: {
      findFirst: jest.fn().mockResolvedValue({id: 1, name: 'NORTH'}),
      findUnique: jest.fn().mockResolvedValue({id: 1, name: 'NORTH'})
    },
    zone_master_quality: {create: jest.fn().mockResolvedValue({id: 1})},
    booking_row_json: {findMany: jest.fn().mockResolvedValue([])},
    planning_file_submission_template_nom: {
      createMany: jest.fn().mockResolvedValue({count: 0}),
      deleteMany: jest.fn().mockResolvedValue({count: 0})
    }
  }
  if (model === 'zone') {
    prisma.zone = {...modelApi, ...prisma.zone, findMany: modelApi.findMany}
  }
  return {prisma, modelApi, txModel}
}

async function expectOverlap(run: () => Promise<any>, prisma: any) {
  try {
    await run()
    throw new Error('expected overlap')
  } catch (error: any) {
    if (error?.message === 'expected overlap') throw error
    expect(error).toBeInstanceOf(HttpException)
    const body = error.getResponse()
    expect(String(body?.error || '')).toMatch(/overlap|exist|used|exitsts/i)
    expect(prisma.$transaction).not.toHaveBeenCalled()
  }
}

function expectAutoEnd(txModel: any) {
  expect(txModel.updateMany).toHaveBeenCalled()
  const write = txModel.create.mock.calls.length ? txModel.create : txModel.update
  expect(write).toHaveBeenCalled()
  expect(txModel.updateMany.mock.invocationCallOrder[0]).toBeLessThan(write.mock.invocationCallOrder[0])
  const data = txModel.updateMany.mock.calls[0][0].data
  expect(data.end_date || data.contract_point_end_date).toBeInstanceOf(Date)
}

describe('auto end date on master-data services', () => {
  it('keeps nomination and metered point end-shift rules', () => {
    const previous = {start_date: new Date('2020-01-01T00:00:00.000Z'), end_date: null}
    const nextStart = new Date('2026-06-01T00:00:00.000Z')
    expect(shouldAddOldPointToEndDateArray(previous, nextStart, null)).toBe(true)
    expect(shouldBlockNewPeriod(nextStart, null, nextStart, null)).toBe(true)
  })

  describe('System Parameter', () => {
    it('still closes an open previous row', async () => {
      const {prisma, txModel} = mockPrisma('system_parameter', [openRow])
      const service = new ParameterSystemParameterService(prisma)
      jest.spyOn(service, 'systemParameterValidate').mockResolvedValue({isValid: true, validateList: []} as any)
      await service.systemParameterCreate({menus_id: 1, system_parameter_id: 2, start_date: start, end_date: null, value: '1'}, 7)
      expectAutoEnd(txModel)
    })

    it('still rejects a closed overlap', async () => {
      const {prisma} = mockPrisma('system_parameter', [closedOverlap])
      const service = new ParameterSystemParameterService(prisma)
      await expectOverlap(
        () => service.systemParameterCreate({menus_id: 1, system_parameter_id: 2, start_date: start, end_date: null, value: '1'}, 7),
        prisma
      )
    })
  })

  describe('Zone', () => {
    const payload = {start_date: start, end_date: null, entry_exit_id: 1, name: 'Z1'}
    it('closes the previous zone', async () => {
      const {prisma, txModel} = mockPrisma('zone', [openRow])
      await new AssetZoneService(prisma).zoneMasterCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real zone overlap', async () => {
      const {prisma} = mockPrisma('zone', [closedOverlap])
      await expectOverlap(() => new AssetZoneService(prisma).zoneMasterCreate(payload, 7), prisma)
    })
  })

  describe('Area', () => {
    const payload = {
      start_date: start,
      end_date: null,
      name: 'A1',
      zone_id: 1,
      entry_exit_id: 1,
      supply_reference_quality_area: null,
      west_supply_reference_quality_area: null,
      east_supply_reference_quality_area: null,
      owner_area: null
    }
    it('closes the previous area', async () => {
      const {prisma, txModel} = mockPrisma('area', [openRow])
      await new AssetAreaService(prisma).areaCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real area overlap', async () => {
      const {prisma} = mockPrisma('area', [closedOverlap])
      await expectOverlap(() => new AssetAreaService(prisma).areaCreate(payload, 7), prisma)
    })
  })

  describe('Customer Type', () => {
    const payload = {start_date: start, end_date: null, entry_exit_id: 1, name: 'IND'}
    it('closes the previous customer type', async () => {
      const {prisma, txModel} = mockPrisma('customer_type', [openRow])
      await new AssetCustomerTypeService(prisma).customerTypeCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real customer type overlap', async () => {
      const {prisma} = mockPrisma('customer_type', [closedOverlap])
      await expectOverlap(() => new AssetCustomerTypeService(prisma).customerTypeCreate(payload, 7), prisma)
    })
  })

  describe('Contract Point', () => {
    const payload = {
      contract_point: 'CP1',
      contract_point_start_date: start,
      contract_point_end_date: null,
      entry_exit_id: 1,
      zone_id: 1,
      area_id: 1,
      contract_nomination_point: []
    }
    const rows = [{...openRow, contract_point_start_date: openRow.start_date, contract_point_end_date: null}]
    const blocked = [{...closedOverlap, contract_point_start_date: closedOverlap.start_date, contract_point_end_date: closedOverlap.end_date}]
    it('closes the previous contract point', async () => {
      const {prisma, txModel} = mockPrisma('contract_point', rows)
      await new AssetContractPointService(prisma, {} as any).contractPointCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real contract point overlap', async () => {
      const {prisma} = mockPrisma('contract_point', blocked)
      await expectOverlap(() => new AssetContractPointService(prisma, {} as any).contractPointCreate(payload, 7), prisma)
    })
  })

  describe('Concept Point', () => {
    const payload = {start_date: start, end_date: null, concept_point: 'C1', type_concept_point_id: 1}
    it('closes the previous concept point', async () => {
      const {prisma, txModel} = mockPrisma('concept_point', [openRow])
      await new AssetConceptPointService(prisma).conceptPointCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real concept point overlap', async () => {
      const {prisma} = mockPrisma('concept_point', [closedOverlap])
      await expectOverlap(() => new AssetConceptPointService(prisma).conceptPointCreate(payload, 7), prisma)
    })
  })

  describe('Non-TPA Point', () => {
    const payload = {start_date: start, end_date: null, non_tpa_point_name: 'N1', area_id: 1, nomination_point_id: 1}
    it('closes the previous non-tpa point', async () => {
      const {prisma, txModel} = mockPrisma('non_tpa_point', [openRow])
      await new AssetNonTpaPointService(prisma).nonTpaPointCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real non-tpa overlap', async () => {
      const {prisma} = mockPrisma('non_tpa_point', [closedOverlap])
      await expectOverlap(() => new AssetNonTpaPointService(prisma).nonTpaPointCreate(payload, 7), prisma)
    })
  })

  describe('Planning Deadline', () => {
    const payload = {start_date: start, end_date: null, term_type_id: 1, hour: 1, minute: 0, day: 1, before_month: 1}
    it('closes the previous deadline', async () => {
      const {prisma, txModel} = mockPrisma('planning_deadline', [openRow])
      await new ParameterPlanningDeadlineService(prisma).planningDeadlineCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real deadline overlap', async () => {
      const {prisma} = mockPrisma('planning_deadline', [closedOverlap])
      await expectOverlap(() => new ParameterPlanningDeadlineService(prisma).planningDeadlineCreate(payload, 7), prisma)
    })
  })

  describe('Nomination Deadline', () => {
    const payload = {start_date: start, end_date: null, user_type_id: 1, nomination_type_id: 1, process_type_id: 1, hour: 1, minute: 0, before_gas_day: 1}
    it('closes the previous nomination deadline', async () => {
      const {prisma, txModel} = mockPrisma('new_nomination_deadline', [openRow])
      const service = new ParameterNominationDeadlineService(prisma)
      jest.spyOn(service, 'validateProcessTypeInOrder').mockResolvedValue({isValid: true} as any)
      await service.nominationDeadlineCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real nomination deadline overlap', async () => {
      const {prisma} = mockPrisma('new_nomination_deadline', [closedOverlap])
      await expectOverlap(() => new ParameterNominationDeadlineService(prisma).nominationDeadlineCreate(payload, 7), prisma)
    })
  })

  describe('Booking Template', () => {
    const payload = {start_date: start, end_date: null, term_type_id: 1, file_period: 1}
    it('closes the previous template', async () => {
      const {prisma, txModel} = mockPrisma('booking_template', [openRow])
      await new ParameterBookingTemplateService(prisma).bookingTemplateCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real template overlap', async () => {
      const {prisma} = mockPrisma('booking_template', [closedOverlap])
      await expectOverlap(() => new ParameterBookingTemplateService(prisma).bookingTemplateCreate(payload, 7), prisma)
    })
  })

  describe('Email Group For Event', () => {
    const payload = {name: 'Ops', email: [], user_type_id: 1, group_id: 1, start_date: start, end_date: null}
    it('closes the previous email group', async () => {
      const {prisma, txModel} = mockPrisma('edit_email_group_for_event', [openRow])
      await new ParameterEmailGroupForEventService(prisma).emailGroupForEventCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real email group overlap', async () => {
      const {prisma} = mockPrisma('edit_email_group_for_event', [closedOverlap])
      await expectOverlap(() => new ParameterEmailGroupForEventService(prisma).emailGroupForEventCreate(payload, 7), prisma)
    })
  })

  describe('Allocation Mode', () => {
    it('closes the previous allocation mode', async () => {
      const {prisma, txModel} = mockPrisma('allocation_mode', [openRow])
      await new AllocationModeService({} as any, prisma).allocationModeCreate({start_date: start, allocation_mode_type_id: 1}, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a future open allocation mode', async () => {
      const future = {id: 3, start_date: new Date('2027-01-01T00:00:00.000Z'), end_date: null}
      const {prisma} = mockPrisma('allocation_mode', [future])
      await expectOverlap(() => new AllocationModeService({} as any, prisma).allocationModeCreate({start_date: start, allocation_mode_type_id: 1}, 7), prisma)
    })
  })

  describe('Config Mode Zone Base Inventory', () => {
    const payload = {start_date: start, end_date: null, zone_id: 1, mode: 'A'}
    it('closes the previous config', async () => {
      const {prisma, txModel} = mockPrisma('config_mode_zone_base_inventory', [openRow])
      const service = new ParameterConfigModeZoneBaseInventoryService(prisma)
      jest.spyOn(service, 'updateModeZoneBaseInventoryToWebSerive').mockResolvedValue(undefined as any)
      await service.configModeZoneBaseInventoryCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real config overlap', async () => {
      const {prisma} = mockPrisma('config_mode_zone_base_inventory', [closedOverlap])
      await expectOverlap(() => new ParameterConfigModeZoneBaseInventoryService(prisma).configModeZoneBaseInventoryCreate(payload, 7), prisma)
    })
  })

  describe('Checking Condition', () => {
    it('closes the previous condition', async () => {
      const {prisma, txModel} = mockPrisma('check_condition', [openRow])
      await new ParameterCheckingConditionService(prisma).checkingConditionCreate({start_date: start, end_date: null}, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real condition overlap', async () => {
      const {prisma} = mockPrisma('check_condition', [closedOverlap])
      await expectOverlap(() => new ParameterCheckingConditionService(prisma).checkingConditionCreate({start_date: start, end_date: null}, 7), prisma)
    })
  })

  describe('Capacity Publication Remark', () => {
    it('closes the previous remark', async () => {
      const {prisma, txModel} = mockPrisma('capacity_publication_remark', [openRow])
      await new ParameterCapacityPublicationRemarkService(prisma).capacityPublicationRemarkCreate({start_date: start, end_date: null, remark: 'r'}, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real remark overlap', async () => {
      const {prisma} = mockPrisma('capacity_publication_remark', [closedOverlap])
      await expectOverlap(() => new ParameterCapacityPublicationRemarkService(prisma).capacityPublicationRemarkCreate({start_date: start, end_date: null, remark: 'r'}, 7), prisma)
    })
  })

  describe('Announcement', () => {
    const payload = {start_date: start, end_date: null, topic: 'Hello', detail: 'd', status: true}
    it('closes the previous announcement', async () => {
      const {prisma, txModel} = mockPrisma('announcement', [openRow])
      await new ParameterAnnouncementService(prisma).announcementCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real announcement overlap', async () => {
      const {prisma} = mockPrisma('announcement', [closedOverlap])
      await expectOverlap(() => new ParameterAnnouncementService(prisma).announcementCreate(payload, 7), prisma)
    })
  })

  describe('Terms and Conditions', () => {
    const payload = {start_date: start, end_date: null, topic: 'Terms', url: 'https://example.test/t.pdf'}
    it('closes the previous terms', async () => {
      const {prisma, txModel} = mockPrisma('t_and_c', [openRow])
      await new ParameterTermAndConditionService(prisma).termAndConditionCreate(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real terms overlap', async () => {
      const {prisma} = mockPrisma('t_and_c', [closedOverlap])
      await expectOverlap(() => new ParameterTermAndConditionService(prisma).termAndConditionCreate(payload, 7), prisma)
    })
  })

  describe('Planning File Submission Template', () => {
    const payload = {start_date: start, end_date: null, term_type_id: 1, group_id: 3, nomination_point: []}
    it('closes the previous template', async () => {
      const {prisma, txModel} = mockPrisma('planning_file_submission_template', [openRow])
      await new PlanningFileSubmissionTemplateService({} as any, prisma).create(payload, 7)
      expectAutoEnd(txModel)
    })
    it('rejects a real template overlap', async () => {
      const {prisma} = mockPrisma('planning_file_submission_template', [closedOverlap])
      await expectOverlap(() => new PlanningFileSubmissionTemplateService({} as any, prisma).create(payload, 7), prisma)
    })
  })
})
