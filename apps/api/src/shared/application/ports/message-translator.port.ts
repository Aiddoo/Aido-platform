import type { SupportedLocale } from "@aido/api/vocabulary";

export type MessageValues = Readonly<Record<string, string | number>>;

export abstract class MessageTranslatorPort {
  abstract translate(
    key: string,
    options: { readonly locale: SupportedLocale; readonly values?: MessageValues },
  ): string;
}
