import type { CSSProperties } from "react";
import { Button, Section } from "react-email";

import type { UserReportTemplateData } from "../../application/ports/email-template-renderer.port.js";
import {
  AdminEmailBlock,
  AdminEmailChecklist,
  AdminEmailFields,
  AdminEmailHeading,
} from "./admin-email-sections.js";
import { EMAIL_COLORS } from "./email-brand.constants.js";
import { EmailLayout, type EmailTemplateProps } from "./email-layout.js";

type UserReportEmailProps = UserReportTemplateData & EmailTemplateProps;

const MISSING_TARGET_ID = "-";

const styles = {
  action: { marginTop: "24px", textAlign: "center" },
  button: {
    display: "inline-block",
    padding: "12px 20px",
    borderRadius: "12px",
    backgroundColor: EMAIL_COLORS.brandDeep,
    color: EMAIL_COLORS.paper,
    fontSize: "15px",
    lineHeight: "20px",
    fontWeight: 600,
    textDecoration: "none",
  },
} satisfies Record<string, CSSProperties>;

export default function UserReportEmail(props: UserReportEmailProps) {
  const { locale, text, supportEmail, detail, resolutionDocsUrl } = props;
  return (
    <EmailLayout
      locale={locale}
      text={text}
      preview={text("user-report.preview", {
        reasonLabel: props.reasonLabel,
        targetUserTag: props.targetUserTag,
      })}
      supportEmail={supportEmail}
    >
      <AdminEmailHeading eyebrow={text("user-report.eyebrow")} title={text("user-report.title")} />
      <AdminEmailFields
        fields={[
          { label: text("user-report.reportId"), value: props.reportId },
          { label: text("user-report.reason"), value: `${props.reasonLabel} (${props.reason})` },
          {
            label: text("user-report.targetType"),
            value: `${props.targetTypeLabel} (${props.targetType})`,
          },
          { label: text("user-report.targetId"), value: props.targetId ?? MISSING_TARGET_ID },
          {
            label: text("user-report.targetUser"),
            value: `${props.targetUserTag} · ${props.targetUserId}`,
          },
          {
            label: text("user-report.reporter"),
            value: `${props.reporterTag} · ${props.reporterId}`,
          },
          { label: text("user-report.submittedAt"), value: props.submittedAt },
          { label: text("user-report.resolutionEndpoint"), value: props.resolutionEndpoint },
        ]}
      />
      <AdminEmailBlock
        title={text("user-report.detail")}
        body={detail ?? text("user-report.noDetail")}
      />
      <AdminEmailChecklist
        title={text("user-report.checklistTitle")}
        steps={[
          text("user-report.checklist.review"),
          text("user-report.checklist.act"),
          text("user-report.checklist.resolve"),
        ]}
      />
      {resolutionDocsUrl != null && (
        <Section style={styles.action}>
          <Button href={resolutionDocsUrl} style={styles.button}>
            {text("user-report.openDocs")}
          </Button>
        </Section>
      )}
    </EmailLayout>
  );
}
