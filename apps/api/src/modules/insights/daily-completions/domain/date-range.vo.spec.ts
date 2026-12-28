import { ErrorCode } from "@aido/api/errors";

import { DomainException } from "#api/shared/domain/exceptions/domain.exception";
import {
  calendarDate,
  createDateRangeFixture,
} from "#test/fixtures/insights/daily-completion.fixture";

describe("날짜별 완료를 세는 구간", () => {
  it.each([
    { length: "하루", start: "2028-02-29", end: "2028-02-29" },
    { length: "양 끝을 넣어 400일", start: "2026-01-01", end: "2027-02-04" },
  ])("[$length]은 만든다", ({ start, end }) => {
    // When
    const range = createDateRangeFixture(start, end);

    // Then
    expect([range.start, range.end]).toEqual([calendarDate(start), calendarDate(end)]);
  });

  it.each([
    { reason: "양 끝을 넣어 401일이면", start: "2026-01-01", end: "2027-02-05" },
    { reason: "끝이 시작보다 하루 이르면", start: "2026-01-02", end: "2026-01-01" },
    { reason: "끝이 시작보다 한참 이르면", start: "2126-01-01", end: "2026-01-01" },
  ])("$reason 거절한다", ({ start, end }) => {
    // When
    const create = () => createDateRangeFixture(start, end);

    // Then
    expect(create).toThrow(DomainException);
    expect(create).toThrow(expect.objectContaining({ errorCode: ErrorCode.SYS_0002 }));
  });
});
