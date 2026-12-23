import type { INestApplication } from "@nestjs/common";
// NodeAdapter의 공개 JSON 파서(@publicApi)다. 패키지 루트가 내보내지 않아 파일 경로로 가져온다
import { json } from "@nestjs/platform-node/body-parser/body-parser.js";

import type { HttpRequest, HttpResponse } from "./http-request.js";

/**
 * 기본 한도(100KB)보다 큰 본문을 받는 라우트. 같은 경로의 기본 파서보다 먼저 등록하고, 본문을 읽고 나면
 * 기본 파서는 건너뛴다. 녹음 정리는 전사 전체와 문장 목록을 함께 보내고,
 * 할 일 일괄 만들기는 200자 제목이 줄마다 하위 항목까지 21개라 한글이면 약 126KB다. 한도 초과는 NodeAdapter가
 * 413 HttpException으로 바꿔 전역 필터가 다른 경로와 같은 SYS_0002로 답한다.
 */
const ROUTE_BODY_LIMITS = [
  { path: "/v1/voice-notes/digest", limit: "256kb" },
  { path: "/v1/todos/batch", limit: "256kb" },
] as const;

export function configureRouteBodyLimits(app: INestApplication): void {
  for (const { path, limit } of ROUTE_BODY_LIMITS) {
    // Nest에 route별 본문 한도 API가 없어(useBodyParser는 전역) 어댑터의 파서를 경로에 직접 단다
    const parse = json({ limit });
    // 이름이 jsonParser인 미들웨어가 이미 있으면 Nest가 전역 JSON 파서를 등록하지 않아 감싼다
    app.use(
      path,
      (request: HttpRequest, response: HttpResponse, next: (error?: unknown) => void) => {
        parse(request, response, next);
      },
    );
  }
}
