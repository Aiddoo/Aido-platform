import { sum } from "es-toolkit";

import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

/** 한 번에 읽고 보내는 대상 수 */
export const RECIPIENT_PAGE_SIZE = 500;

/** 사용자 ID 오름차순으로 afterUserId 다음부터 limit명. 보내는 사이 대상이 바뀌어도 한 번 지나간 사람은 다시 나오지 않는다 */
export interface RecipientPage {
  readonly afterUserId: UserId | null;
  readonly limit: number;
}

/** 대상 전체를 한 배열에 올리지 않고 묶음마다 넘긴다. 빈 묶음은 넘기지 않는다 */
export async function* readRecipientPages<TRecipient>(
  readPage: (page: RecipientPage) => Promise<readonly TRecipient[]>,
  userIdOf: (recipient: TRecipient) => string,
): AsyncGenerator<readonly TRecipient[]> {
  let afterUserId: UserId | null = null;
  for (;;) {
    const recipients: readonly TRecipient[] = await readPage({
      afterUserId,
      limit: RECIPIENT_PAGE_SIZE,
    });
    const last = recipients.at(-1);
    if (last == null) {
      return;
    }
    yield recipients;
    if (recipients.length < RECIPIENT_PAGE_SIZE) {
      return;
    }
    afterUserId = UserId.reconstitute(userIdOf(last));
  }
}

/** 묶음을 차례로 보내고 보낸 수를 더한다. 앞 묶음을 다 보낸 뒤에 다음 묶음을 읽는다 */
export async function sendRecipientPages<TRecipient>(
  pages: AsyncIterable<readonly TRecipient[]> | Iterable<readonly TRecipient[]>,
  sendPage: (recipients: readonly TRecipient[]) => Promise<number>,
): Promise<number> {
  const sentCounts: number[] = [];
  for await (const recipients of pages) {
    sentCounts.push(await sendPage(recipients));
  }
  return sum(sentCounts);
}
