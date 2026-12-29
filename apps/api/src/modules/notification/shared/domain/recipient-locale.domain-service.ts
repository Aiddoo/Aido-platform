import { resolveSupportedLocale, type SupportedLocale } from "@aido/api/vocabulary";

export type RecipientLocaleOf = (userId: string) => SupportedLocale;

export function recipientLocaleOf(
  storedLocales: ReadonlyMap<string, string | null>,
): RecipientLocaleOf {
  return (userId) => resolveSupportedLocale(storedLocales.get(userId));
}
