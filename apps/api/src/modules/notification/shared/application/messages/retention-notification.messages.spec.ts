import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";

import {
  createRetentionNotificationMessage,
  type RetentionNotificationInput,
} from "./retention-notification.messages.js";

const translator = await createTestMessageTranslator();

const context = (user: number) => ({
  recipientId: `user-${user}`,
  occurrenceKey: "2026-08-28",
});

describe("createRetentionNotificationMessage", () => {
  it("같은 사용자·단계·날짜는 재시도에도 같은 copy를 반환한다", () => {
    // Given
    const input: RetentionNotificationInput = {
      translator,
      stage: "D1",
      copyKey: "d1_no_todo",
      locale: "ko",
      selectionContext: context(1),
    };

    // When
    const first = createRetentionNotificationMessage(input);
    const retry = createRetentionNotificationMessage(input);

    // Then
    expect(retry).toEqual(first);
    expect(first.variantId).toMatch(/^d1_no_todo\.v[1-3]$/);
  });

  it("여러 사용자에게 둘 이상의 variant를 안정적으로 분산한다", () => {
    // When
    const messages = Array.from({ length: 30 }, (_, user) =>
      createRetentionNotificationMessage({
        translator,
        locale: "ko",
        stage: "D3",
        copyKey: "d3_restart",
        selectionContext: context(user),
      }),
    );

    // Then
    expect(new Set(messages.map(({ variantId }) => variantId)).size).toBeGreaterThan(1);
  });

  it("stage와 copyKey의 불가능한 조합은 컴파일되지 않는다", () => {
    // When
    type ImpossibleInput = {
      translator: typeof translator;
      locale: "ko";
      stage: "D0";
      copyKey: "d7_restart";
      selectionContext: { recipientId: string; occurrenceKey: string };
    };

    // Then
    expectTypeOf<ImpossibleInput>().not.toExtend<RetentionNotificationInput>();
  });
});
