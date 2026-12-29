import { USER_ROLE } from "@aido/api/vocabulary";
import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";

import type { HttpRequest } from "#api/platform/http/http-request";

import { adminRequired, invalidAccessToken } from "../../../application/sessions.errors.js";

// JwtAuthGuard 뒤에 둔다. request.user가 채워져 있어야 한다
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<HttpRequest>();

    if (!user) {
      throw invalidAccessToken("User information not found");
    }

    if (typeof user !== "object" || !("role" in user) || user.role !== USER_ROLE.ADMIN) {
      throw adminRequired();
    }

    return true;
  }
}
