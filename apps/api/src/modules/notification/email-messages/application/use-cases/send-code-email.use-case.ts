import { toEmailMessage } from "../email-message.mapper.js";
import type { EmailTemplateRendererPort } from "../ports/email-template-renderer.port.js";
import type {
  CodeEmailSenderPort,
  EmailDispatch,
  SendCodeEmailCommand,
} from "../ports/queued-email-sender.port.js";
import type { QueueEmailMessageUseCase } from "./queue-email-message.use-case.js";

interface SendCodeEmailDependencies {
  readonly renderer: Pick<EmailTemplateRendererPort, "render">;
  readonly queueEmailMessage: Pick<QueueEmailMessageUseCase, "execute">;
}

// 인증·비밀번호 재설정·비밀번호 설정 코드 메일을 받는 사람 언어로 렌더해 큐에 담는다
export class SendCodeEmailUseCase implements CodeEmailSenderPort {
  readonly #dependencies: SendCodeEmailDependencies;

  constructor(dependencies: SendCodeEmailDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: SendCodeEmailCommand): Promise<EmailDispatch> {
    const template = { kind: command.kind, data: command.templateData };
    const body = await this.#dependencies.renderer.render(template, command.locale);
    return this.#dependencies.queueEmailMessage.execute(toEmailMessage(command.to, template, body));
  }
}
