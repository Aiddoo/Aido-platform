import type { InquiryTemplateData } from "./email-template-renderer.port.js";

export interface SendInquiryEmailCommand {
  readonly to: string;
  readonly templateData: InquiryTemplateData;
}

// 문의는 요청 안에서 발송하고, 사용자가 다시 보낼 수 있도록 실패를 돌려준다.
export type EmailSendResult =
  | { readonly status: "sent" }
  | { readonly status: "rejected"; readonly reason: "budget_exhausted" | "delivery_failed" };

export abstract class InquiryEmailSenderPort {
  abstract execute(command: SendInquiryEmailCommand): Promise<EmailSendResult>;
}
