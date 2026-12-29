import type { CurrentUserPayload } from "@aido/api/contracts/auth/v1";
import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";

import type { HttpRequest } from "#api/platform/http/http-request";
import { RequestClientReader } from "#api/platform/http/request-client/request-client.store";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { RequireRequestAiConsentUseCase } from "../../../../ai-generations/application/use-cases/require-request-ai-consent.use-case.js";
import { authenticationRequired } from "../../../application/parsed-drafts.errors.js";

interface AuthenticatedRequest extends HttpRequest {
  user?: CurrentUserPayload;
}

@Injectable()
export class AiDataSharingConsentGuard implements CanActivate {
  readonly #requestConsent: Pick<RequireRequestAiConsentUseCase, "execute">;
  readonly #requestClientReader: RequestClientReader;

  constructor(
    requestConsent: RequireRequestAiConsentUseCase,
    requestClientReader: RequestClientReader,
  ) {
    this.#requestConsent = requestConsent;
    this.#requestClientReader = requestClientReader;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (user == null) {
      throw authenticationRequired();
    }

    const { appVersion } = this.#requestClientReader.current();
    await this.#requestConsent.execute(UserId.reconstitute(user.userId), appVersion);
    return true;
  }
}
