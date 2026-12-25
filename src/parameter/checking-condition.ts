import {HttpException, HttpStatus, Inject, Injectable} from '@nestjs/common'
import {PrismaService} from 'prisma/prisma.service'

import * as dayjs from 'dayjs'
import * as utc from 'dayjs/plugin/utc'
import * as timezone from 'dayjs/plugin/timezone'

import * as isBetween from 'dayjs/plugin/isBetween' // นำเข้า plugin isBetween
import {getTodayEndAdd7, getTodayNowAdd7, getTodayStartAdd7} from 'src/common/utils/date.util'
import {autoEndRange, autoEndRowData, classifyAutoEndDate} from 'src/common/utils/auto-end-date.util'
dayjs.extend(isBetween) // เปิดใช้งาน plugin isBetween
dayjs.extend(utc)
dayjs.extend(timezone)

@Injectable()
export class ParameterCheckingConditionService {
  constructor(private prisma: PrismaService) {}

  async checkingCondition() {
    const checkingCondition = await this.prisma.check_condition.findMany({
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
        id: 'desc'
      }
    })
    return checkingCondition
  }

  async checkingConditionOnce(id: any) {
    const checkingConditionOnce = await this.prisma.check_condition.findUnique({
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
    })
    return checkingConditionOnce
  }

  async checkingConditionCreate(payload: any, userId: any) {
    const {start_date, end_date, ...dataWithout} = payload

    const checkSE = await this.prisma.check_condition.findMany({})
    const range = autoEndRange(start_date, end_date)
    const decision = classifyAutoEndDate(checkSE, range.start, range.end)

    if (decision.action === 'overlap') {
      throw new HttpException(
        {
          status: HttpStatus.BAD_REQUEST,
          error: 'Start Date and End Date should not overlap'
        },
        HttpStatus.BAD_REQUEST
      )
    } else {
      const checkingConditionCreate = await this.prisma.$transaction(async (tx) => {
        if (decision.action === 'autoEnd') {
          await tx.check_condition.updateMany({
            where: {id: {in: decision.ids}},
            data: autoEndRowData(range.start, userId)
          })
        }
        return tx.check_condition.create({
        data: {
          ...dataWithout,
          // active: true,
          version: String(checkSE.length + 1 < 10 ? `000${checkSE.length + 1}` : checkSE.length + 1 < 100 ? `00${checkSE.length + 1}` : checkSE.length + 1 < 1000 ? `0${checkSE.length + 1}` : checkSE.length + 1),
          start_date: start_date ? getTodayNowAdd7(start_date).toDate() : null,
          end_date: end_date ? getTodayNowAdd7(end_date).toDate() : null,
          create_date: getTodayNowAdd7().toDate(),
          create_date_num: getTodayNowAdd7().unix(),
          create_by_account: {
            connect: {
              id: Number(userId) // Prisma จะใช้ connect แทนการใช้ create_by โดยตรง
            }
          }
        }
      })
      })
      return checkingConditionCreate
    }
  }

  async checkingConditionEdit(payload: any, userId: any, id: any) {
    const {start_date, end_date, ...dataWithout} = payload

    const checkSE = await this.prisma.check_condition.findMany({
      where: {
        id: {
          not: Number(id)
        }
      }
    })
    const range = autoEndRange(start_date, end_date)
    const decision = classifyAutoEndDate(checkSE, range.start, range.end, Number(id))

    if (decision.action === 'overlap') {
      throw new HttpException(
        {
          status: HttpStatus.BAD_REQUEST,
          error: 'Start Date and End Date should not overlap'
        },
        HttpStatus.BAD_REQUEST
      )
    } else {
      const checkingConditionEdit = await this.prisma.$transaction(async (tx) => {
        if (decision.action === 'autoEnd') {
          await tx.check_condition.updateMany({
            where: {id: {in: decision.ids}},
            data: autoEndRowData(range.start, userId)
          })
        }
        return tx.check_condition.update({
          where: {
            id: Number(id)
          },
          data: {
            ...dataWithout,
            start_date: start_date ? getTodayNowAdd7(start_date).toDate() : null,
            end_date: end_date ? getTodayNowAdd7(end_date).toDate() : null,
            update_date: getTodayNowAdd7().toDate(),
            update_by_account: {
              connect: {
                id: Number(userId)
              }
            },
            update_date_num: getTodayNowAdd7().unix()
          }
        })
      })
      return checkingConditionEdit
    }
  }
}
