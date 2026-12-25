import {classifyAutoEndDate} from './auto-end-date.util'

const day = (iso: string) => new Date(iso)

describe('classifyAutoEndDate', () => {
  const start = day('2026-03-01T00:00:00.000Z')

  it('passes when there is no existing row', () => {
    expect(classifyAutoEndDate([], start, null)).toEqual({action: 'ok'})
  })

  it('closes the previous open row at the new start', () => {
    const rows = [{id: 4, start_date: day('2026-01-01T00:00:00.000Z'), end_date: null}]
    expect(classifyAutoEndDate(rows, start, null)).toEqual({action: 'autoEnd', ids: [4]})
  })

  it('does not treat the same instant as an overlap', () => {
    const rows = [{id: 4, start_date: day('2026-01-01T00:00:00.000Z'), end_date: start}]
    expect(classifyAutoEndDate(rows, start, day('2026-04-01T00:00:00.000Z'))).toEqual({action: 'ok'})
  })

  it('rejects a row that already has an end inside the new range', () => {
    const rows = [
      {
        id: 4,
        start_date: day('2026-01-01T00:00:00.000Z'),
        end_date: day('2026-03-15T00:00:00.000Z')
      }
    ]
    expect(classifyAutoEndDate(rows, start, day('2026-04-01T00:00:00.000Z'))).toEqual({action: 'overlap'})
  })

  it('ignores the row being edited', () => {
    const rows = [{id: 9, start_date: day('2026-01-01T00:00:00.000Z'), end_date: null}]
    expect(classifyAutoEndDate(rows, start, null, 9)).toEqual({action: 'ok'})
  })

  it('rejects when the new start is before an open row', () => {
    const rows = [{id: 7, start_date: day('2026-04-01T00:00:00.000Z'), end_date: null}]
    expect(classifyAutoEndDate(rows, start, null)).toEqual({action: 'overlap'})
  })

  it('rejects when an open previous row is mixed with a real overlap', () => {
    const rows = [
      {id: 4, start_date: day('2026-01-01T00:00:00.000Z'), end_date: null},
      {
        id: 5,
        start_date: day('2026-02-01T00:00:00.000Z'),
        end_date: day('2026-03-20T00:00:00.000Z')
      }
    ]
    expect(classifyAutoEndDate(rows, start, null)).toEqual({action: 'overlap'})
  })

  it('closes every open previous row of the same key', () => {
    const rows = [
      {id: 2, start_date: day('2025-01-01T00:00:00.000Z'), end_date: null},
      {id: 3, start_date: day('2025-06-01T00:00:00.000Z'), end_date: null}
    ]
    expect(classifyAutoEndDate(rows, start, null)).toEqual({action: 'autoEnd', ids: [2, 3]})
  })

  it('passes when an open row starts at or after the new end', () => {
    const rows = [{id: 8, start_date: day('2026-05-01T00:00:00.000Z'), end_date: null}]
    expect(classifyAutoEndDate(rows, start, day('2026-04-01T00:00:00.000Z'))).toEqual({action: 'ok'})
  })
})
