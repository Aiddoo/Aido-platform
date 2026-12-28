import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { catchError, type Observable } from "rxjs";

import { quotaExhausted } from "#api/modules/access/quota-charges/access-quota-charges.public";
import type { HttpRequest } from "#api/platform/http/http-request";
import { readRequestUserId } from "#api/platform/http/request-user-id";
import { RequestValidationException } from "#api/platform/http/request-validation.errors";

import { GetAiUsageUseCase } from "../../../application/use-cases/get-ai-usage.use-case.js";

@Injectable()
export class ParseTodoQuotaInterceptor implements NestInterceptor {
  readonly #getAiUsage: Pick<GetAiUsageUseCase, "execute">;

  constructor(getAiUsage: GetAiUsageUseCase) {
    this.#getAiUsage = getAiUsage;
  }

  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    return next.handle().pipe(
      catchError(async (error: unknown) => {
        // 1.14.x는 입력 오류와 한도 소진이 겹치면 AI_1303으로 구독 안내를 연다.
        if (!(error instanceof RequestValidationException)) {
          throw error;
        }
        const userId = readRequestUserId(context.switchToHttp().getRequest<HttpRequest>());
        if (userId == null) {
          throw error;
        }
        const quota = await this.#getAiUsage.execute({ userId });
        if (quota.remaining === 0) {
          throw quotaExhausted("AI_PARSE", quota);
        }
        throw error;
      }),
    );
  }
}
