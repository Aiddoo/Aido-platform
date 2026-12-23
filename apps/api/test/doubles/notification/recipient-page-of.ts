import type { RecipientPage } from "#api/modules/notification/reminders/application/ports/recipient-page.port";

// Drizzle reader처럼 사용자 ID 오름차순으로 afterUserId 다음부터 limit명을 준다
export function recipientPageOf<TRecipient>(
  recipients: readonly TRecipient[],
  page: RecipientPage,
  userIdOf: (recipient: TRecipient) => string,
): TRecipient[] {
  const after = page.afterUserId?.value;
  return recipients
    .filter((recipient) => after == null || userIdOf(recipient) > after)
    .toSorted((left, right) => (userIdOf(left) < userIdOf(right) ? -1 : 1))
    .slice(0, page.limit);
}
