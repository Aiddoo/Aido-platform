import { ErrorCode, Errors } from "@aido/api/errors";
import type { OpenAPIObject, ResponsesObject } from "@nestjs/swagger";
import { z } from "zod";

import { listApiOperations } from "#test/setup/list-api-operations";

const errorResponseCodeSchema = z.object({
  content: z.object({
    "application/json": z.object({
      schema: z.object({
        properties: z.object({
          error: z.object({
            properties: z.object({
              code: z.object({ enum: z.array(z.string()).optional(), example: z.string() }),
            }),
          }),
        }),
      }),
    }),
  }),
});

/** 응답에 선언된 오류 코드 목록. 단일 코드 응답은 example 하나, 여러 코드 응답은 enum 전체다. */
export function declaredErrorCodes(response: unknown): string[] {
  const parsed = errorResponseCodeSchema.safeParse(response);
  if (!parsed.success) {
    return [];
  }
  const code = parsed.data.content["application/json"].schema.properties.error.properties.code;
  return code.enum ?? [code.example];
}

// 출시 명세가 생략한 응답이다. 새 오류를 허용하는 목록이 아니며 현재 코드와 상태를 먼저 검증한다.
const DOCUMENTED_AFTER_RELEASE = [
  ["GET /v1/weather/forecast", ErrorCode.AUTH_0101],
  ["GET /v1/weather/conditions", ErrorCode.AUTH_0101],
  ["GET /v2/weather", ErrorCode.AUTH_0101],
  ["PUT /v1/weather/location", ErrorCode.AUTH_0101],
  ["PUT /v2/weather/location", ErrorCode.AUTH_0101],
  ["POST /v1/admin/notifications/broadcast", ErrorCode.AUTH_0101],
  ["POST /v1/admin/notifications/targeted", ErrorCode.AUTH_0101],
  ["GET /v1/admin/growth/summary", ErrorCode.AUTH_0101],
  ["GET /v1/weather/forecast", ErrorCode.WEATHER_1902],
  ["GET /v1/weather/conditions", ErrorCode.WEATHER_1902],
  ["PATCH /v1/todos/{id}/category", ErrorCode.TODO_0811],
  ["POST /v1/memos", ErrorCode.MEMO_2004],
  ["POST /v1/auth/verify-email", ErrorCode.VERIFY_0754],
  ["POST /v1/auth/forgot-password", ErrorCode.VERIFY_0753],
  ["GET /v1/weekly-achievements/{year}/{week}", ErrorCode.ACHIEVEMENT_1801],
] as const;

const CORRECTED_UNAUTHORIZED = [
  [
    "POST /v1/auth/verify-email",
    [ErrorCode.VERIFY_0751],
    [ErrorCode.EMAIL_0504, ErrorCode.EMAIL_0505],
  ],
  [
    "POST /v1/auth/login",
    [ErrorCode.EMAIL_0503, ErrorCode.USER_0602],
    [ErrorCode.USER_0602, ErrorCode.USER_0608],
  ],
  [
    "POST /v1/auth/refresh",
    [
      ErrorCode.AUTH_0104,
      ErrorCode.SESSION_0701,
      ErrorCode.SESSION_0702,
      ErrorCode.SESSION_0703,
      ErrorCode.SESSION_0704,
    ],
    [ErrorCode.AUTH_0104, ErrorCode.SESSION_0704],
  ],
  [
    "DELETE /v1/auth/sessions/{sessionId}",
    [ErrorCode.AUTH_0101, ErrorCode.SESSION_0701],
    [ErrorCode.AUTH_0107, ErrorCode.SESSION_0701],
  ],
  ["DELETE /v1/auth/account", [ErrorCode.AUTH_0101, ErrorCode.USER_0602], [ErrorCode.USER_0602]],
  [
    "POST /v1/auth/link",
    [ErrorCode.AUTH_0101, ErrorCode.SOCIAL_0202],
    [ErrorCode.AUTH_0107, ErrorCode.SOCIAL_0202],
  ],
  [
    "POST /v1/auth/password",
    [ErrorCode.AUTH_0101, ErrorCode.VERIFY_0751],
    [ErrorCode.AUTH_0107, ErrorCode.VERIFY_0751],
  ],
  [
    "PATCH /v1/auth/password",
    [ErrorCode.AUTH_0101, ErrorCode.USER_0602],
    [ErrorCode.AUTH_0107, ErrorCode.USER_0602],
  ],
  [
    "POST /v1/auth/link-with-code",
    [ErrorCode.AUTH_0101, ErrorCode.USER_0602],
    [ErrorCode.AUTH_0107, ErrorCode.SOCIAL_0202],
  ],
] as const;

function responseCodeField(response: ResponsesObject[string]) {
  const schema =
    response != null && "content" in response
      ? response.content?.["application/json"]?.schema
      : null;
  const error = schema != null && "properties" in schema ? schema.properties?.error : null;
  const code = error != null && "properties" in error ? error.properties?.code : null;
  if (code == null || "$ref" in code) {
    throw new Error("401 응답에서 오류 코드 스키마를 찾지 못했습니다.");
  }
  return code;
}

// 현재 응답은 원본 스냅샷으로 검사한다. 출시 지문에는 교정한 상태와 401의 code.enum만 당시 표기로 돌린다.
export function projectReleasedResponseDocs(paths: OpenAPIObject["paths"]) {
  const copy = structuredClone(paths);
  const byRoute = new Map(
    listApiOperations(copy).map(({ route, operation }) => [route, operation.responses]),
  );
  const responsesFor = (route: string) => {
    const responses = byRoute.get(route);
    if (!responses) {
      throw new Error(`출시 API 경로 누락 ${route}`);
    }
    return responses;
  };

  for (const [route, code] of DOCUMENTED_AFTER_RELEASE) {
    const responses = responsesFor(route);
    const status = Errors[code].httpStatus;
    expect(declaredErrorCodes(responses[status]), route).toEqual([code]);
    delete responses[status];
  }
  for (const provider of ["google", "kakao", "naver"]) {
    for (const action of ["start", "web-callback"]) {
      const route = `GET /v1/auth/${provider}/${action}`;
      const responses = responsesFor(route);
      expect(responses["302"], route).toEqual({ description: expect.stringContaining("Location") });
      delete responses["302"];
    }
  }
  for (const [route, current, released] of CORRECTED_UNAUTHORIZED) {
    const response = responsesFor(route)["401"];
    expect(declaredErrorCodes(response), route).toEqual(current);
    const field = responseCodeField(response);
    if (released.length === 1) {
      delete field.enum;
    } else {
      field.enum = [...released];
    }
  }
  return copy;
}
