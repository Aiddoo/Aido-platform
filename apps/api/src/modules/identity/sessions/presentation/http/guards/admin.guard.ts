import type { CurrentUserPayload } from "@aido/api/contracts/auth/v1";
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";

import type { HttpRequest } from "#api/platform/http/http-request";

import { adminRequired, invalidAccessToken } from "../../../application/sessions.errors.js";

// JwtAuthGuard 뒤에 둔다. request.user가 채워져 있어야 한다
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<HttpRequest & { user?: CurrentUserPayload }>();
    const user = request.user;

    if (!user) {
      throw invalidAccessToken("User information not found");
    }

    if (user.role !== "ADMIN") {
      throw adminRequired();
    }

    return true;
  }
}
