import { withJobSignal } from "./job-cancellation.js";
import { readRecipientPages, sendRecipientPages } from "./recipient-page.js";

describe("readRecipientPages", () => {
  it.each([2, 3])("대상이 %i명일 때 직전 묶음의 마지막 사용자 다음부터 읽는다", async (count) => {
    // Given
    const users = ["a", "b", "c"].slice(0, count);
    const pages = readRecipientPages(
      async ({ afterUserId, limit }) =>
        users.filter((id) => afterUserId == null || id > afterUserId.value).slice(0, limit),
      (id) => id,
      2,
    );

    // When
    const received = await Array.fromAsync(pages);

    // Then
    expect(received).toEqual(count === 2 ? [["a", "b"]] : [["a", "b"], ["c"]]);
  });
});

describe("sendRecipientPages — 묶음 발송", () => {
  it("페이지를 읽는 동안 작업이 취소되면 해당 묶음을 발송하지 않는다", async () => {
    // Given
    const controller = new AbortController();
    const reason = new Error("cancelled");
    const pages = readRecipientPages(
      async () => {
        controller.abort(reason);
        return ["one"];
      },
      (userId) => userId,
    );
    const send = vi.fn().mockResolvedValue(1);

    // When
    const result = withJobSignal(controller.signal, () => sendRecipientPages(pages, send));

    // Then
    await expect(result).rejects.toBe(reason);
    expect(send).not.toHaveBeenCalled();
  });

  it("한 묶음을 보낸 직후 취소되면 다음 페이지를 요청하지 않는다", async () => {
    // Given
    const controller = new AbortController();
    const reason = new Error("cancelled");
    const read = vi.fn(async () => ["one"]);
    const pages = readRecipientPages(read, (userId) => userId, 1);

    // When
    const result = withJobSignal(controller.signal, () =>
      sendRecipientPages(pages, async () => {
        controller.abort(reason);
        return 1;
      }),
    );

    // Then
    await expect(result).rejects.toBe(reason);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("앞 묶음을 다 보낸 뒤 다음 묶음을 읽고 보낸 수를 더한다", async () => {
    // Given
    const steps: string[] = [];
    async function* readPages() {
      steps.push("첫 묶음 읽기");
      yield ["u1", "u2"];
      steps.push("둘째 묶음 읽기");
      yield ["u3"];
    }

    // When
    const sentCount = await sendRecipientPages(readPages(), async (userIds) => {
      steps.push(`${userIds.join(",")} 보내기`);
      return userIds.length;
    });

    // Then
    expect(sentCount).toBe(3);
    expect(steps).toEqual(["첫 묶음 읽기", "u1,u2 보내기", "둘째 묶음 읽기", "u3 보내기"]);
  });

  it("보낼 묶음이 없으면 0이다", async () => {
    // When
    const sentCount = await sendRecipientPages([], async () => 1);

    // Then
    expect(sentCount).toBe(0);
  });

  it("한 묶음이 실패하면 다음 묶음을 읽지 않고 그 오류를 던진다", async () => {
    // Given
    const readPages: string[] = [];
    function* pages() {
      for (const page of ["첫 묶음", "둘째 묶음"]) {
        readPages.push(page);
        yield [page];
      }
    }

    // When
    const result = sendRecipientPages(pages(), async () => {
      throw new Error("발행 실패");
    });

    // Then
    await expect(result).rejects.toThrow("발행 실패");
    expect(readPages).toEqual(["첫 묶음"]);
  });
});
