import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { SUPPORT_EMAIL_ADDRESS, SUPPORTED_LOCALES } from "@aido/api/vocabulary";
import { NestFactory } from "@nestjs/core";

import type { EmailTemplate } from "#api/modules/notification/email-messages/application/ports/email-template-renderer.port";
import { EmailTemplateMail } from "#api/modules/notification/email-messages/infrastructure/templates/email-template.mail";
import { AppI18nModule } from "#api/platform/i18n/i18n.module";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";

const OUTPUT_DIRECTORY = join(import.meta.dirname, "../tmp/email-previews");

const code = { code: "482916", expiryMinutes: 10 };

const previews = {
  verification: { kind: "verification", data: code },
  "password-reset": { kind: "password-reset", data: code },
  "password-setup": { kind: "password-setup", data: code },
  inquiry: {
    kind: "inquiry",
    data: {
      userEmail: "user@example.com",
      category: "BUG_REPORT",
      categoryLabel: "버그 신고",
      content: "할 일을 저장하면 앱이 멈춰요.\n어제부터 계속 그래요.",
      submittedAt: "2026-11-17 14:30 (KST)",
    },
  },
  "user-report": {
    kind: "user-report",
    data: {
      reportId: "clz7x5p8k0123qz0z8z8z8z8z",
      reporterId: "clz7x5p8k0001qz0z8z8z8z8z",
      reporterTag: "MORNING7",
      targetUserId: "clz7x5p8k0005qz0z8z8z8z8z",
      targetUserTag: "NIGHT42",
      targetType: "COMMENT",
      targetTypeLabel: "댓글",
      targetId: "clz7x5p8k0099qz0z8z8z8z8z",
      reason: "HARASSMENT",
      reasonLabel: "괴롭힘·혐오",
      detail: "댓글에 욕설이 있어요.",
      submittedAt: "2026-11-17 18:00 (KST)",
      resolutionEndpoint: "POST /v1/admin/reports/clz7x5p8k0123qz0z8z8z8z8z/resolution",
      resolutionDocsUrl: "https://api.example.com/api/admin/docs#/Admin/resolveUserReport",
    },
  },
} satisfies { [Kind in EmailTemplate["kind"]]: Extract<EmailTemplate, { kind: Kind }> };

const context = await NestFactory.createApplicationContext(AppI18nModule, { logger: false });
try {
  const mail = new EmailTemplateMail(SUPPORT_EMAIL_ADDRESS, context.get(MessageTranslatorPort));
  mkdirSync(OUTPUT_DIRECTORY, { recursive: true });
  for (const template of Object.values(previews)) {
    for (const locale of SUPPORTED_LOCALES) {
      const { html, text } = await mail.render({ template, locale });
      const filename = `${template.kind}.${locale}`;
      writeFileSync(join(OUTPUT_DIRECTORY, `${filename}.html`), html);
      writeFileSync(join(OUTPUT_DIRECTORY, `${filename}.txt`), text);
    }
  }
  console.log(`email previews: ${OUTPUT_DIRECTORY}`);
} finally {
  await context.close();
}
