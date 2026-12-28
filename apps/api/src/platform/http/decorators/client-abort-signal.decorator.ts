import { createParamDecorator, type ExecutionContext } from "@nestjs/common";

import type { HttpRequest } from "../http-request.js";

export const ClientAbortSignal = createParamDecorator<undefined, AbortSignal>(
  (_data, context: ExecutionContext) => context.switchToHttp().getRequest<HttpRequest>().signal,
);
