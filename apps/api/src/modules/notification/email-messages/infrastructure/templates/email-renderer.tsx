import type { ReactElement } from "react";
import { render, toPlainText } from "react-email";
import { match } from "ts-pattern";

import type {
  EmailTemplate,
  RenderedEmail,
} from "../../application/ports/email-template-renderer.port.js";
import type { EmailTemplateProps } from "./email-layout.js";
import InquiryEmail from "./inquiry.email.js";
import UserReportEmail from "./user-report.email.js";
import VerificationCodeEmail from "./verification-code.email.js";

interface EmailContent {
  readonly subject: string;
  readonly element: ReactElement;
}

// 텍스트 본문의 제목을 대문자로 바꾸지 않는다(영문 제목이 소리치듯 읽힌다)
const PLAIN_TEXT_OPTIONS = { selectors: [{ selector: "h1", options: { uppercase: false } }] };

function contentOf(template: EmailTemplate, options: EmailTemplateProps): EmailContent {
  const { text } = options;
  return match(template)
    .with(
      { kind: "verification" },
      { kind: "password-reset" },
      { kind: "password-setup" },
      ({ kind, data }) => ({
        subject: text(`code.${kind}.subject`),
        element: <VerificationCodeEmail {...options} kind={kind} {...data} />,
      }),
    )
    .with({ kind: "inquiry" }, ({ data }) => ({
      subject: text("inquiry.subject", { categoryLabel: data.categoryLabel }),
      element: <InquiryEmail {...options} {...data} />,
    }))
    .with({ kind: "user-report" }, ({ data }) => ({
      subject: text("user-report.subject", {
        reasonLabel: data.reasonLabel,
        targetTypeLabel: data.targetTypeLabel,
        targetUserTag: data.targetUserTag,
      }),
      element: <UserReportEmail {...options} {...data} />,
    }))
    .exhaustive();
}

export async function renderEmail(
  template: EmailTemplate,
  options: EmailTemplateProps,
): Promise<RenderedEmail> {
  const { subject, element } = contentOf(template, options);
  const html = await render(element);
  return { subject, html, text: toPlainText(html, PLAIN_TEXT_OPTIONS) };
}
