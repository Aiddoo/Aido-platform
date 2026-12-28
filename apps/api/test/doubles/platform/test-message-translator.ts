import { Test } from "@nestjs/testing";
import { afterAll } from "vitest";

import { AppI18nModule } from "#api/platform/i18n/i18n.module";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";

export async function createTestMessageTranslator(): Promise<MessageTranslatorPort> {
  const module = await Test.createTestingModule({ imports: [AppI18nModule] }).compile();
  afterAll(() => module.close());
  return module.get(MessageTranslatorPort);
}
