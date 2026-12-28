import { withJobSignal } from "#api/shared/application/job-cancellation";
import {
  FakePushChannel,
  pushChannelRegistryOf,
} from "#test/doubles/notification/fake-push-channel";

import type { PushChannel } from "../../../shared/domain/push-channel.constants.js";
import { PushTicketId } from "../../domain/push-ticket-id.vo.js";
import type { PushMessage } from "../ports/push-channel.port.js";
import { PushChannelResultCountMismatchError } from "../push-dispatches.errors.js";
import { SendPushMessagesUseCase } from "./send-push-messages.use-case.js";

function message(token: string): PushMessage {
  return {
    channel: "EXPO",
    token,
    platform: "IOS",
    title: "title",
    body: "body",
    priority: "high",
    ttlSeconds: 3600,
  };
}

describe("SendPushMessagesUseCase", () => {
  it("전송 준비 중 작업이 취소되면 채널을 호출하지 않는다", async () => {
    // Given
    const expo = new FakePushChannel();
    const useCase = new SendPushMessagesUseCase({ channels: pushChannelRegistryOf(expo) });
    const signal = AbortSignal.abort();

    // When
    const result = withJobSignal(signal, () => useCase.execute([message("phone")]));

    // Then
    await expect(result).rejects.toBe(signal.reason);
    expect(expo.sentBatches).toEqual([]);
  });

  it("메시지를 토큰의 채널 구현으로 보내고 결과를 입력 순서로 돌려준다", async () => {
    // Given
    const expo = new FakePushChannel();
    expo.nextResults = async (messages) =>
      messages.map((sent) =>
        sent.token === "tablet"
          ? { token: sent.token, status: "rejected", failure: { kind: "DEVICE_UNREGISTERED" } }
          : {
              token: sent.token,
              status: "accepted",
              ticketId: PushTicketId.reconstitute(`ticket-${sent.token}`),
            },
      );
    const useCase = new SendPushMessagesUseCase({ channels: pushChannelRegistryOf(expo) });

    // When
    const results = await useCase.execute([message("phone"), message("tablet"), message("mac")]);

    // Then
    expect(expo.sentBatches).toEqual([[message("phone"), message("tablet"), message("mac")]]);
    expect(results.map((result) => [result.token, result.status])).toEqual([
      ["phone", "accepted"],
      ["tablet", "rejected"],
      ["mac", "accepted"],
    ]);
  });

  it("채널이 메시지 수와 다른 수의 결과를 주면 결과를 발송에 잇지 않고 실패한다", async () => {
    // Given
    const expo = new FakePushChannel();
    expo.nextResults = async ([first]) =>
      first == null
        ? []
        : [
            {
              token: first.token,
              status: "accepted",
              ticketId: PushTicketId.reconstitute("ticket-first"),
            },
          ];
    const useCase = new SendPushMessagesUseCase({ channels: pushChannelRegistryOf(expo) });

    // When
    const sending = useCase.execute([message("phone"), message("tablet")]);

    // Then
    await expect(sending).rejects.toThrow(new PushChannelResultCountMismatchError("EXPO", 2, 1));
  });

  it("어휘에 없는 채널의 메시지가 섞이면 뒤 결과를 당겨 잇지 않고 실패한다", async () => {
    // Given
    const expo = new FakePushChannel();
    const useCase = new SendPushMessagesUseCase({ channels: pushChannelRegistryOf(expo) });
    // 다른 이미지가 저장한 채널 값은 타입 밖에서 들어온다
    const unknownChannel: PushChannel = JSON.parse('"WEB_PUSH"');

    // When
    const sending = useCase.execute([
      message("phone"),
      { ...message("browser"), channel: unknownChannel },
      message("tablet"),
    ]);

    // Then
    await expect(sending).rejects.toThrow("Push message result missing: index=1, channel=WEB_PUSH");
  });

  it("보낼 메시지가 없으면 채널을 부르지 않는다", async () => {
    // Given
    const expo = new FakePushChannel();
    const useCase = new SendPushMessagesUseCase({ channels: pushChannelRegistryOf(expo) });

    // When
    const results = await useCase.execute([]);

    // Then
    expect(results).toEqual([]);
    expect(expo.sentBatches).toEqual([]);
  });
});
