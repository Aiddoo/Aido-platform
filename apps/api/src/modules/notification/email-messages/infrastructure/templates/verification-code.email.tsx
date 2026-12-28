import type { CSSProperties } from "react";
import { Heading, Hr, Section, Text } from "react-email";

import type { VerificationCodeTemplateData } from "../../application/ports/email-template-renderer.port.js";
import type { CodeEmailKind } from "../../domain/email-delivery.constants.js";
import { EMAIL_CODE_FONT_FAMILY, EMAIL_COLORS } from "./email-brand.constants.js";
import { EmailLayout, type EmailTemplateProps } from "./email-layout.js";

interface VerificationCodeEmailProps extends VerificationCodeTemplateData, EmailTemplateProps {
  readonly kind: CodeEmailKind;
}

const CODE_LETTER_SPACING_PX = 8;

const styles = {
  title: {
    margin: "0 0 12px",
    fontSize: "24px",
    lineHeight: "32px",
    fontWeight: 700,
    color: EMAIL_COLORS.ink,
  },
  intro: { margin: "0 0 24px", fontSize: "16px", lineHeight: "26px", color: EMAIL_COLORS.ink },
  codeBox: {
    backgroundColor: EMAIL_COLORS.brandSoft,
    borderRadius: "16px",
    padding: "20px 16px 24px",
    textAlign: "center",
  },
  codeLabel: {
    margin: "0 0 8px",
    fontSize: "13px",
    lineHeight: "20px",
    fontWeight: 600,
    color: EMAIL_COLORS.ink,
  },
  code: {
    margin: 0,
    // 글자 사이 간격이 마지막 글자 뒤에도 붙어 같은 너비를 앞에 두어 가운데를 맞춘다
    paddingLeft: `${CODE_LETTER_SPACING_PX}px`,
    fontFamily: EMAIL_CODE_FONT_FAMILY,
    fontSize: "34px",
    lineHeight: "44px",
    fontWeight: 700,
    letterSpacing: `${CODE_LETTER_SPACING_PX}px`,
    color: EMAIL_COLORS.ink,
  },
  expiry: { margin: "16px 0 0", fontSize: "14px", lineHeight: "22px", color: EMAIL_COLORS.muted },
  divider: { margin: "24px 0", borderTop: `1px solid ${EMAIL_COLORS.line}` },
  ignore: { margin: 0, fontSize: "14px", lineHeight: "22px", color: EMAIL_COLORS.muted },
} satisfies Record<string, CSSProperties>;

// 인증·비밀번호 재설정·비밀번호 설정 코드 메일은 문구만 다르고 모양이 같다
export default function VerificationCodeEmail({
  locale,
  text,
  kind,
  code,
  expiryMinutes,
  supportEmail,
}: VerificationCodeEmailProps) {
  const duration = new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "minute",
    unitDisplay: "long",
  }).format(expiryMinutes);
  return (
    <EmailLayout
      locale={locale}
      text={text}
      preview={text(`code.${kind}.preview`, { duration })}
      supportEmail={supportEmail}
    >
      <Heading as="h1" style={styles.title}>
        {text(`code.${kind}.title`)}
      </Heading>
      <Text style={styles.intro}>{text(`code.${kind}.intro`)}</Text>
      <Section style={styles.codeBox}>
        <Text style={styles.codeLabel}>{text("code.label")}</Text>
        <Text style={styles.code}>{code}</Text>
      </Section>
      <Text style={styles.expiry}>{text("code.expiry", { duration })}</Text>
      <Hr style={styles.divider} />
      <Text style={styles.ignore}>{text(`code.${kind}.ignore`)}</Text>
    </EmailLayout>
  );
}
