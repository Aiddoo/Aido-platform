import { z } from "zod";

/** 순간(instant): ISO 8601 UTC. 예: 2026-01-17T10:00:00.000Z */
export const datetimeSchema = z.iso.datetime();
export const nullableDatetimeSchema = datetimeSchema.nullable();

/** 사용자 타임존 기준 달력 날짜. 예: 2026-01-17 */
export const dateSchema = z.iso.date();
export const nullableDateSchema = dateSchema.nullable();

/** 사용자 타임존 기준 벽시계 시각(24시간). 예: 09:30 */
export const timeOfDaySchema = z.iso
  .time({
    precision: z.TimePrecision.Minute,
    error: (issue) =>
      issue.code === "invalid_format" ? "시간 형식이 올바르지 않습니다 (HH:mm)" : undefined,
  })
  .meta({
    // 출시 명세의 캡처 그룹 표기는 유지하고 실제 검증은 Zod에 맡긴다.
    pattern: String.raw`^([01]\d|2[0-3]):([0-5]\d)$`,
  });

const MILLISECONDS_PER_DAY = 86_400_000;

// ISO 날짜만 UTC 자정으로 읽어 사용자 지역의 일광절약시간 전환과 무관하게 날짜 차이를 구한다.
export function calendarDaysBetween(startDate: string, endDate: string): number {
  return (Date.parse(endDate) - Date.parse(startDate)) / MILLISECONDS_PER_DAY;
}
