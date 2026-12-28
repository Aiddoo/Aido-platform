// 심사에 제출한 2.0.0의 기준은 sourceCommit의 OpenAPI 스냅샷이다. 1.19.0과 같은 지문은 그 계약에서 검사한다.
export const RELEASED_V2_0_0_OPENAPI_CONTRACT = {
  releasedClientVersion: "2.0.0",
  sourceCommit: "8672d5d41d26a13ef6ffc9be6fc2f665af4b83a6",
  schemaFingerprints: {
    CatBadgeListResponseDto: "bcde695b6ce4bc883c2e54de42307fba0ef24c38ea48cf4e7124331917773fee",
    UpdateTodoSchedulesDto: "db748184d1f08e31f57d3da27d89659922319e35cd6c23a21890376bef323f10",
    UpdateTodoSchedulesResponseDto:
      "516f681d2f79547ac68a1d1d4c4342143ea4e12ff4d86ae402ecf2956465a421",
  },
  operationFingerprints: {
    "POST /v1/ai/reports/first": "e3d6eb4cab2ff54e62f7fdefdc885858d31bbee017d502a27f6358562390b00a",
    "GET /v1/cat-badges": "76c9b49c043627498fc6615191755a8c75da79c5d0e983a2ef98dc12f0729130",
    "PATCH /v1/todos/schedules": "858bee0ffb052976ec0c4a897eb51ca4b884af2d49d02a7219472f8608e5f6d5",
  },
} as const;
