import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { type Observable, takeLast, tap } from "rxjs";

import type { HttpRequest } from "#api/platform/http/http-request";
import { readRequestUserId } from "#api/platform/http/request-user-id";

export function interceptSessionActivity(
  context: ExecutionContext,
  next: CallHandler<unknown>,
  onAuthenticated: (userId: string) => void,
): Observable<unknown> {
  const request = context.switchToHttp().getRequest<HttpRequest>();
  const userId = readRequestUserId(request);
  if (!userId) {
    return next.handle();
  }

  const { user } = request;
  // refresh는 핸들러에서 세션을 확인하므로 Nest가 응답으로 쓸 마지막 값이 확정될 때까지 기다린다.
  if (user != null && typeof user === "object" && "refreshToken" in user) {
    return next.handle().pipe(
      takeLast(1),
      tap(() => onAuthenticated(userId)),
    );
  }

  onAuthenticated(userId);
  return next.handle();
}
