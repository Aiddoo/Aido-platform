import type { SupportedLocale } from "@aido/api/vocabulary";
import type { Mailable } from "@nestjs/mail";
import pMemoize from "p-memoize";

import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";

import type {
  EmailTemplate,
  RenderedEmail,
} from "../../application/ports/email-template-renderer.port.js";

interface LocalizedEmailTemplate {
  readonly template: EmailTemplate;
  readonly locale: SupportedLocale;
}

function importEmailRenderer() {
  return import("./email-renderer.js");
}

/** `@nestjs/mail` 메일 클래스. 템플릿 하나를 받는 사람 언어의 제목·HTML·텍스트로 렌더한다. */
export class EmailTemplateMail implements Mailable<LocalizedEmailTemplate> {
  readonly #supportEmail: string;
  readonly #translator: Pick<MessageTranslatorPort, "translate">;
  readonly #loadRenderer: typeof importEmailRenderer;

  constructor(
    supportEmail: string,
    translator: Pick<MessageTranslatorPort, "translate">,
    importRenderer = importEmailRenderer,
  ) {
    this.#supportEmail = supportEmail;
    this.#translator = translator;
    // 첫 발송 전에는 React Email을 불러오지 않는다. 실패하면 다음 렌더가 다시 시도한다.
    this.#loadRenderer = pMemoize(importRenderer);
  }

  async render({ template, locale }: LocalizedEmailTemplate): Promise<RenderedEmail> {
    const renderer = await this.#loadRenderer();
    return renderer.renderEmail(template, {
      locale,
      supportEmail: this.#supportEmail,
      text: (key, values) => this.#translator.translate(`email.${key}`, { locale, values }),
    });
  }
}
