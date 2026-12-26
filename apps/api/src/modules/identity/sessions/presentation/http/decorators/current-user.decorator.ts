import type { CurrentUserPayload } from "@aido/api/contracts/auth/v1";
import { createParamDecorator, ExecutionContext } from "@nestjs/common";

import type { HttpRequest } from "#api/platform/http/http-request";

import { authenticatedUserSchema } from "./authenticated-user.dto.js";

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserPayload | undefined, context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest<HttpRequest>();
    const parsedUser = authenticatedUserSchema.safeParse(request.user);

    if (!parsedUser.success) {
      return undefined;
    }

    return data ? parsedUser.data[data] : parsedUser.data;
  },
);
