import { Mailer, MailModule, type MailTransport } from "@nestjs/mail";
import { Test } from "@nestjs/testing";

import { EmailTemplateMail } from "#api/modules/notification/email-messages/infrastructure/templates/email-template.mail";
import { AppI18nModule } from "#api/platform/i18n/i18n.module";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";

export interface TestMailer {
  readonly mailer: Mailer;
  close(): Promise<void>;
}

// 운영과 같은 메일 클래스에 전송만 바꿔 끼운 Mailer. moduleRetry는 어댑터가 send마다 재시도를 끄는지 보려고 켠다
export async function createTestMailer(
  transport: MailTransport,
  moduleRetry: number | false = false,
): Promise<TestMailer> {
  const module = await Test.createTestingModule({
    imports: [
      AppI18nModule,
      MailModule.forRoot({
        transport,
        from: { name: "Aido", address: "noreply@example.com" },
        retry: moduleRetry,
      }),
    ],
    providers: [
      {
        provide: EmailTemplateMail,
        inject: [MessageTranslatorPort],
        useFactory: (translator: MessageTranslatorPort) =>
          new EmailTemplateMail("support@example.com", translator),
      },
    ],
  }).compile();
  return { mailer: module.get(Mailer), close: () => module.close() };
}
