import type { CurrentUserPayload } from "@aido/api/contracts/auth/v1";
import { createParamDecorator, type ExecutionContext } from "@nestjs/common";

import type { HttpRequest } from "#api/platform/http/http-request";

import { invalidAccessToken } from "../../../application/sessions.errors.js";
import { authenticatedUserSchema } from "./authenticated-user.dto.js";

export const CurrentUser = createParamDecorator<undefined, CurrentUserPayload>(
  (_data, context: ExecutionContext) => {
    const parsed = authenticatedUserSchema.safeParse(
      context.switchToHttp().getRequest<HttpRequest>().user,
    );
    if (!parsed.success) {
      throw invalidAccessToken();
    }
    return parsed.data;
  },
);
