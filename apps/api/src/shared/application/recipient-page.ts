import { currentJobSignal } from "#api/shared/application/job-cancellation";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export const RECIPIENT_PAGE_SIZE = 500;

/** 사용자 ID 오름차순으로 afterUserId 다음부터 limit명. 보내는 사이 대상이 바뀌어도 한 번 지나간 사람은 다시 나오지 않는다 */
export interface RecipientPage {
  readonly afterUserId: UserId | null;
  readonly limit: number;
}

export async function* readRecipientPages<TRecipient>(
  readPage: (page: RecipientPage) => Promise<readonly TRecipient[]>,
  userIdOf: (recipient: TRecipient) => string,
  limit = RECIPIENT_PAGE_SIZE,
): AsyncGenerator<readonly TRecipient[]> {
  let afterUserId: UserId | null = null;
  for (;;) {
    currentJobSignal()?.throwIfAborted();
    const recipients: readonly TRecipient[] = await readPage({
      afterUserId,
      limit,
    });
    currentJobSignal()?.throwIfAborted();
    const last = recipients.at(-1);
    if (last == null) {
      return;
    }
    yield recipients;
    if (recipients.length < limit) {
      return;
    }
    afterUserId = UserId.reconstitute(userIdOf(last));
  }
}

export async function sendRecipientPages<TRecipient>(
  pages: AsyncIterable<readonly TRecipient[]> | Iterable<readonly TRecipient[]>,
  sendPage: (recipients: readonly TRecipient[]) => Promise<number>,
): Promise<number> {
  const signal = currentJobSignal();
  signal?.throwIfAborted();
  let sentCount = 0;
  for await (const recipients of pages) {
    signal?.throwIfAborted();
    sentCount += await sendPage(recipients);
    signal?.throwIfAborted();
  }
  return sentCount;
}
