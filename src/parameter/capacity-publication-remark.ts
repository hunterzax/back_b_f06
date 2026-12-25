import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable
} from '@nestjs/common'
import {PrismaService} from 'prisma/prisma.service'

import * as dayjs from 'dayjs'
import * as utc from 'dayjs/plugin/utc'
import * as timezone from 'dayjs/plugin/timezone'

import * as isBetween from 'dayjs/plugin/isBetween' // นำเข้า plugin isBetween
import {
  getTodayEndAdd7,
  getTodayNowAdd7,
  getTodayStartAdd7
} from 'src/common/utils/date.util'
import {autoEndRange, autoEndRowData, classifyAutoEndDate} from 'src/common/utils/auto-end-date.util'
dayjs.extend(isBetween) // เปิดใช้งาน plugin isBetween
dayjs.extend(utc)
dayjs.extend(timezone)

@Injectable()
export class ParameterCapacityPublicationRemarkService {
  constructor(
    private prisma: PrismaService
  ) {}

  capacityPublicationRemark() {
    return this.prisma.capacity_publication_remark.findMany(
      {
        where: {},
        include: {
          create_by_account: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true
            }
          },
          update_by_account: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true
            }
          }
        },
        orderBy: {
          id: 'asc'
        }
      }
    )
  }

  capacityPublicationRemarkOnce(
    id: any
  ) {
    return this.prisma.capacity_publication_remark.findUnique(
      {
        where: {
          id: Number(id)
        },
        include: {
          create_by_account: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true
            }
          },
          update_by_account: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true
            }
          }
        }
      }
    )
  }

  async capacityPublicationRemarkCreate(
    payload: any,
    userId: any
  ) {
    const {
      start_date,
      end_date,
      ...dataWithout
    } = payload

    const checkSE =
      await this.prisma.capacity_publication_remark.findMany(
        {
          where: {}
        }
      )
    const range = autoEndRange(start_date, end_date)
    const decision = classifyAutoEndDate(checkSE, range.start, range.end)

    if (decision.action === 'overlap') {
      throw new HttpException(
        {
          status:
            HttpStatus.BAD_REQUEST,
          error:
            'Start Date and End Date should not overlap'
        },
        HttpStatus.BAD_REQUEST
      )
    } else {
      const capacityPublicationRemarkCreate =
        await this.prisma.$transaction(async (tx) => {
          if (decision.action === 'autoEnd') {
            await tx.capacity_publication_remark.updateMany({
              where: {id: {in: decision.ids}},
              data: autoEndRowData(range.start, userId)
            })
          }
          return tx.capacity_publication_remark.create(
          {
            data: {
              ...dataWithout,
              start_date:
                start_date
                  ? getTodayNowAdd7(
                      start_date
                    ).toDate()
                  : null,
              end_date:
                end_date
                  ? getTodayNowAdd7(
                      end_date
                    ).toDate()
                  : null,
              create_date:
                getTodayNowAdd7().toDate(),
              create_date_num:
                getTodayNowAdd7().unix(),
              create_by_account:
                {
                  connect: {
                    id: Number(
                      userId
                    ) // Prisma จะใช้ connect แทนการใช้ create_by โดยตรง
                  }
                }
            }
          }
        )
        })
      return capacityPublicationRemarkCreate
    }
  }

  async capacityPublicationRemarkEdit(
    payload: any,
    userId: any,
    id: any
  ) {
    const {
      start_date,
      end_date,
      ...dataWithout
    } = payload

    const checkSE =
      await this.prisma.capacity_publication_remark.findMany(
        {
          where: {
            id: {
              not: Number(id)
            }
          }
        }
      )
    const range = autoEndRange(start_date, end_date)
    const decision = classifyAutoEndDate(checkSE, range.start, range.end)

    if (decision.action === 'overlap') {
      throw new HttpException(
        {
          status:
            HttpStatus.BAD_REQUEST,
          error:
            'Start Date and End Date should not overlap'
        },
        HttpStatus.BAD_REQUEST
      )
    } else {
      const capacityPublicationRemarkEdit =
        await this.prisma.$transaction(async (tx) => {
          if (decision.action === 'autoEnd') {
            await tx.capacity_publication_remark.updateMany({
              where: {id: {in: decision.ids}},
              data: autoEndRowData(range.start, userId)
            })
          }
          return tx.capacity_publication_remark.update(
          {
            where: {
              id: Number(id)
            },
            data: {
              ...dataWithout,
              start_date:
                start_date
                  ? getTodayNowAdd7(
                      start_date
                    ).toDate()
                  : null,
              end_date:
                end_date
                  ? getTodayNowAdd7(
                      end_date
                    ).toDate()
                  : null,
              update_date:
                getTodayNowAdd7().toDate(),
              update_by_account:
                {
                  connect: {
                    id: Number(
                      userId
                    )
                  }
                },
              update_date_num:
                getTodayNowAdd7().unix()
            }
          }
        )
        })
      return capacityPublicationRemarkEdit
    }
  }

  capacityPublicationRemarkUse() {
    const todayStart =
      getTodayStartAdd7().toDate()
    const todayEnd =
      getTodayEndAdd7().toDate()

    return this.prisma.capacity_publication_remark.findFirst(
      {
        where: {
          start_date: {
            lte: todayEnd // start_date ต้องก่อนหรือเท่ากับสิ้นสุดวันนี้
          },
          end_date: {
            gte: todayStart // end_date ต้องหลังหรือเท่ากับเริ่มต้นวันนี้
          }
        },
        include: {
          create_by_account: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true
            }
          },
          update_by_account: {
            select: {
              id: true,
              email: true,
              first_name: true,
              last_name: true
            }
          }
        },
        orderBy: {
          create_date: 'desc'
        }
      }
    )
  }
}
