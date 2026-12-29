import type { SupportedLocale } from "@aido/api/vocabulary";

import type { CodeEmailKind } from "../../domain/email-delivery.constants.js";
import type {
  UserReportTemplateData,
  VerificationCodeTemplateData,
} from "./email-template-renderer.port.js";

// queued는 큐 접수까지 보장한다. 실제 전송과 재시도는 워커가 맡는다.
export type EmailDispatch =
  | { readonly status: "queued" }
  | { readonly status: "rejected"; readonly reason: "budget_exhausted" | "queue_unavailable" };

export interface SendCodeEmailCommand {
  readonly to: string;
  readonly kind: CodeEmailKind;
  readonly templateData: VerificationCodeTemplateData;
  readonly locale: SupportedLocale;
}

export abstract class CodeEmailSenderPort {
  abstract execute(command: SendCodeEmailCommand): Promise<EmailDispatch>;
}

export interface SendUserReportEmailCommand {
  readonly to: string;
  readonly templateData: UserReportTemplateData;
}

export abstract class UserReportEmailSenderPort {
  abstract execute(command: SendUserReportEmailCommand): Promise<EmailDispatch>;
}
