import { type SupportedLocale, VERIFICATION_CODE } from "@aido/api/vocabulary";

import type { CodeEmailSenderPort } from "#api/modules/notification/email-messages/notification-email-messages.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";

import type { VerificationType } from "../../domain/verifications.constants.js";
import { VerificationLogEvent } from "../verifications.log-events.js";

export interface SendVerificationCodeCommand {
  readonly userId: string;
  readonly email: string;
  readonly code: string;
  readonly type: VerificationType;
  readonly emailLocale: SupportedLocale;
}

interface SendVerificationCodeDependencies {
  readonly emailSender: Pick<CodeEmailSenderPort, "execute">;
  readonly logger: ApplicationLoggerPort;
}

/** 발송 큐에 담았으면 true. 담지 못해도 예외를 던지지 않고 호출자가 다시 보내게 안내한다 */
export class SendVerificationCodeUseCase {
  readonly #dependencies: SendVerificationCodeDependencies;

  constructor(dependencies: SendVerificationCodeDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: SendVerificationCodeCommand): Promise<boolean> {
    const { emailSender, logger } = this.#dependencies;
    const emailKinds = {
      EMAIL_VERIFY: "verification",
      PASSWORD_RESET: "password-reset",
      PASSWORD_SETUP: "password-setup",
    } as const;
    const dispatch = await emailSender.execute({
      to: command.email,
      kind: emailKinds[command.type],
      templateData: { code: command.code, expiryMinutes: VERIFICATION_CODE.EXPIRY_MINUTES },
      locale: command.emailLocale,
    });

    if (dispatch.status === "rejected") {
      logger.error({
        event: VerificationLogEvent.VERIFICATION_EMAIL_FAILED,
        verificationType: command.type,
        userId: command.userId,
        reason: dispatch.reason,
      });
    }
    return dispatch.status === "queued";
  }
}
