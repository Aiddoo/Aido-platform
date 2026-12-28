import type { CurrentUserPayload } from "@aido/api/contracts/auth/v1";
import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";

import { AiDataSharingConsentReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { HttpRequest } from "#api/platform/http/http-request";
import { RequestClientReader } from "#api/platform/http/request-client/request-client.store";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { canShareWithAi } from "../../../../shared/domain/ai-data-sharing-consent.domain-service.js";
import {
  aiDataSharingConsentRequired,
  authenticationRequired,
} from "../../../application/parsed-drafts.errors.js";

interface AuthenticatedRequest extends HttpRequest {
  user?: CurrentUserPayload;
}

@Injectable()
export class AiDataSharingConsentGuard implements CanActivate {
  readonly #consentReader: Pick<AiDataSharingConsentReaderPort, "getAiDataSharingConsent">;
  readonly #requestClientReader: RequestClientReader;
  readonly #clock: ClockPort;

  constructor(
    consentReader: AiDataSharingConsentReaderPort,
    requestClientReader: RequestClientReader,
    clock: ClockPort,
  ) {
    this.#consentReader = consentReader;
    this.#requestClientReader = requestClientReader;
    this.#clock = clock;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (user == null) {
      throw authenticationRequired();
    }

    const { appVersion } = this.#requestClientReader.current();
    const consent = await this.#consentReader.getAiDataSharingConsent(
      UserId.reconstitute(user.userId),
    );
    if (!canShareWithAi({ consent, appVersion, now: this.#clock.now() })) {
      throw aiDataSharingConsentRequired(consent.status().decision);
    }
    return true;
  }
}
