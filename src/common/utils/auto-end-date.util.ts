import {getTodayNowAdd7, getTodayStartAdd7} from './date.util'

export type AutoEndRow = {
  id: number
  start_date: Date | string | null
  end_date: Date | string | null
}

export type AutoEndDecision =
  | {action: 'ok'}
  | {action: 'autoEnd'; ids: number[]}
  | {action: 'overlap'}

/**
 * แปลงวันจากแถว master data เป็นเวลาเทียบ
 * ค่าว่างหรือวันที่อ่านไม่ได้คืน null เพราะแถวนั้นยังวางบนไทม์ไลน์ไม่ได้
 * @param value วันที่จากฐานข้อมูลหรือ payload
 * @returns เวลาเป็นมิลลิวินาที หรือ null เมื่อไม่มีวันที่ที่ใช้ได้
 */
function toTime(value: Date | string | null | undefined): number | null {
  if (value == null || value === '') return null
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(time) ? null : time
}

/**
 * ตัดสินว่าช่วงใหม่ทับแถว key เดียวกัน หรือต้องปิด end ของแถวก่อนหน้า
 * ผ่านเมื่อไม่มีแถวที่ช่วงคาบเกี่ยว
 * ปิด end เมื่อทุกแถวที่คาบเกี่ยวไม่มี end และ start ไม่เกิน start ใหม่ เพราะแถวเดิมใช้ถึงก่อนวันเริ่มของแถวใหม่
 * overlap เมื่อมีแถวที่ปิดปลายแล้วคาบเกี่ยวจริง หรือแถวที่ยังเปิดแต่ start อยู่หลัง start ใหม่ เพราะปิด end แล้วจะทับช่วงที่ยังไม่เริ่ม
 * วันเดียวกันไม่ทับ: end ของแถวเดิมที่เท่ากับ start ใหม่ถือว่าเลิกใช้ตั้งแต่วันนั้น
 * @param rows แถว key เดียวกัน
 * @param startDate ต้นช่วงของรายการใหม่
 * @param endDate ปลายช่วงของรายการใหม่ เป็น null เมื่อยังไม่กำหนดวันสิ้นสุด
 * @param excludeId id ของแถวที่กำลังแก้ จะไม่ถูกนำมาเทียบ
 * @returns action ok, autoEnd พร้อม id ที่ต้องเซ็ต end, หรือ overlap
 */
export function classifyAutoEndDate(
  rows: AutoEndRow[],
  startDate: Date,
  endDate: Date | null,
  excludeId?: number | null
): AutoEndDecision {
  const newStart = toTime(startDate)
  const newEnd = toTime(endDate)
  if (newStart == null) {
    return {action: 'overlap'}
  }

  const skippedId = excludeId == null ? null : Number(excludeId)
  const overlappingIds: number[] = []
  const autoEndIds: number[] = []

  for (const row of rows || []) {
    const id = Number(row?.id)
    if (skippedId != null && id === skippedId) continue

    const rowStart = toTime(row?.start_date)
    const rowEnd = toTime(row?.end_date)
    const endedBeforeNewStart = rowEnd != null && rowEnd <= newStart
    const startsAfterNewEnd = newEnd != null && rowStart != null && rowStart >= newEnd
    if (endedBeforeNewStart || startsAfterNewEnd) continue

    overlappingIds.push(id)
    if (rowEnd == null && rowStart != null && rowStart <= newStart) {
      autoEndIds.push(id)
    }
  }

  if (overlappingIds.length === 0) {
    return {action: 'ok'}
  }
  if (autoEndIds.length === overlappingIds.length) {
    return {action: 'autoEnd', ids: autoEndIds}
  }
  return {action: 'overlap'}
}

/**
 * ช่วงวันที่ของรายการใหม่ที่ต้นวันตาม Asia/Bangkok
 * ไม่มี start ใช้ต้นวันนี้ เพราะแถวที่เปิดอยู่ต้องมีวันอ้างอิงสำหรับปิด end
 * end ว่างหมายถึงยังไม่กำหนดวันสิ้นสุด
 * @param startDate วันเริ่มจาก payload
 * @param endDate วันสิ้นสุดจาก payload
 * @returns ต้นช่วงและปลายช่วงที่ใช้เทียบกับแถวเดิม
 */
export function autoEndRange(startDate: any, endDate: any) {
  const start = startDate ? getTodayStartAdd7(startDate) : getTodayStartAdd7()
  const end = endDate ? getTodayStartAdd7(endDate) : null
  return {
    start: start.isValid() ? start.toDate() : getTodayStartAdd7().toDate(),
    end: end && end.isValid() ? end.toDate() : null
  }
}

/**
 * ฟิลด์ที่ใช้ปิด end ของแถวก่อนหน้าใน updateMany
 * endDate เป็น start ของแถวใหม่ เพราะวันนั้นเป็นวันแรกที่แถวเดิมเลิกใช้
 * ใช้ update_by แบบ scalar เพราะ updateMany กำหนดความสัมพันธ์ด้วย connect ไม่ได้
 * @param endDate วันที่สิ้นสุดที่ต้องเขียนลงแถวเดิม
 * @param userId ผู้แก้ไข
 * @param endField ชื่อคอลัมน์ end ของตารางนั้น
 * @returns ข้อมูลอัปเดตของแถวเดิม
 */
export function autoEndRowData(endDate: Date, userId: number, endField = 'end_date') {
  const now = getTodayNowAdd7()
  return {
    [endField]: endDate,
    update_date: now.toDate(),
    update_by: Number(userId),
    update_date_num: now.unix()
  }
}
