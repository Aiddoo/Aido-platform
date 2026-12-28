import {
  type InquiryDeliveryResult,
  InquiryMailerPort,
} from "#api/modules/support/inquiries/application/ports/inquiry-mailer.port";
import type { InquirySubmissionReadModel } from "#api/modules/support/inquiries/application/read-models/inquiry-submission.read-model";

// 보낸 문의를 모으고 정해 둔 결과를 돌려준다
export class StubInquiryMailer extends InquiryMailerPort {
  readonly attempts: InquirySubmissionReadModel[] = [];
  result: InquiryDeliveryResult | Error = { status: "sent" };

  async deliver(submission: InquirySubmissionReadModel): Promise<InquiryDeliveryResult> {
    this.attempts.push(submission);
    if (this.result instanceof Error) {
      throw this.result;
    }
    return this.result;
  }
}
