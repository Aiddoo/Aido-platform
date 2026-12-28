import type { InquiryTemplateData } from "../../application/ports/email-template-renderer.port.js";
import {
  AdminEmailBlock,
  AdminEmailChecklist,
  AdminEmailFields,
  AdminEmailHeading,
} from "./admin-email-sections.js";
import { EmailLayout, type EmailTemplateProps } from "./email-layout.js";

type InquiryEmailProps = InquiryTemplateData & EmailTemplateProps;

export default function InquiryEmail({
  locale,
  text,
  supportEmail,
  userEmail,
  categoryLabel,
  content,
  submittedAt,
}: InquiryEmailProps) {
  return (
    <EmailLayout
      locale={locale}
      text={text}
      preview={text("inquiry.preview", { categoryLabel, userEmail })}
      supportEmail={supportEmail}
    >
      <AdminEmailHeading eyebrow={text("inquiry.eyebrow")} title={text("inquiry.title")} />
      <AdminEmailFields
        fields={[
          { label: text("inquiry.userEmail"), value: userEmail },
          { label: text("inquiry.category"), value: categoryLabel },
          { label: text("inquiry.submittedAt"), value: submittedAt },
        ]}
      />
      <AdminEmailBlock title={text("inquiry.content")} body={content} />
      <AdminEmailChecklist
        title={text("inquiry.checklistTitle")}
        steps={[
          text("inquiry.checklist.classify"),
          text("inquiry.checklist.reproduce"),
          text("inquiry.checklist.reply"),
        ]}
      />
    </EmailLayout>
  );
}
