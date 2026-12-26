import { TodoId } from "#api/modules/planning/todos/planning-todos-queries.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import { suppressLogger } from "#test/setup/suppress-logger";

import { SentCheerId } from "../../domain/sent-cheer-id.vo.js";
import { SentNudgeId } from "../../domain/sent-nudge-id.vo.js";
import { NotificationQueueAdapter } from "../jobs/notification-queue.adapter.js";
import { NOTIFICATION_QUEUE } from "../jobs/notification.queue.js";
import { NotificationEventQueueAdapter } from "./notification-event-queue.adapter.js";

const occurredAt = Temporal.Instant.from("2026-11-03T15:30:00Z");
const sender = UserId.reconstitute("sender");
const receiver = UserId.reconstitute("receiver");

function createEventQueue() {
  const jobQueue = new InMemoryJobQueue();
  const eventQueue = new NotificationEventQueueAdapter(
    new NotificationQueueAdapter(jobQueue, new FixedClock(occurredAt)),
  );
  return { eventQueue, jobQueue };
}

describe("NotificationEventQueueAdapter — 다른 Context의 알림 이벤트", () => {
  beforeEach(suppressLogger);

  it("배포 전 서버도 읽을 수 있게 id를 원시값으로 풀어 저장한다", async () => {
    // Given
    const { eventQueue, jobQueue } = createEventQueue();

    // When
    await eventQueue.enqueueFollowNew({
      followerId: sender,
      followingId: receiver,
      followerName: "보낸 사람",
    });
    await eventQueue.enqueueFollowMutual({
      userId: receiver,
      friendId: sender,
      friendName: "보낸 사람",
    });
    await eventQueue.enqueueNudgeSent({
      nudgeId: SentNudgeId.reconstitute(7),
      senderId: sender,
      receiverId: receiver,
      senderName: "보낸 사람",
      todoId: TodoId.reconstitute(11),
      todoTitle: "산책",
      message: "힘내",
    });
    await eventQueue.enqueueCheerSent({
      cheerId: SentCheerId.reconstitute(3),
      senderId: sender,
      receiverId: receiver,
      senderName: "보낸 사람",
      message: "멋져",
    });
    await eventQueue.enqueueBillingIssue({ userId: receiver, occurredAt });
    await eventQueue.enqueueFriendCompleted({
      friendId: sender,
      friendName: "보낸 사람",
      notifyUserIds: [receiver],
      timezone: "Asia/Seoul",
    });
    await eventQueue.enqueueMilestoneReached({ userId: receiver, milestone: "STREAK_3" });

    // Then
    const people = { senderId: "sender", receiverId: "receiver", senderName: "보낸 사람" };
    expect(jobQueue.jobsIn(NOTIFICATION_QUEUE).map(({ payload }) => payload)).toEqual([
      {
        name: "follow-new",
        data: { followerId: "sender", followingId: "receiver", followerName: "보낸 사람" },
      },
      {
        name: "follow-mutual",
        data: { userId: "receiver", friendId: "sender", friendName: "보낸 사람" },
      },
      {
        name: "nudge-sent",
        data: { ...people, nudgeId: 7, todoId: 11, todoTitle: "산책", message: "힘내" },
      },
      { name: "cheer-sent", data: { ...people, cheerId: 3, message: "멋져" } },
      { name: "billing-issue", data: { userId: "receiver" } },
      {
        name: "friend-completed",
        data: {
          friendId: "sender",
          friendName: "보낸 사람",
          notifyUserIds: ["receiver"],
          timezone: "Asia/Seoul",
        },
      },
      { name: "milestone-reached", data: { userId: "receiver", milestone: "STREAK_3" } },
    ]);
  });

  it("할 일이 없는 콕은 할 일 칸 없이 저장한다", async () => {
    // Given
    const { eventQueue, jobQueue } = createEventQueue();

    // When
    await eventQueue.enqueueNudgeSent({
      nudgeId: SentNudgeId.reconstitute(8),
      senderId: sender,
      receiverId: receiver,
      senderName: "보낸 사람",
    });

    // Then
    expect(jobQueue.jobsIn(NOTIFICATION_QUEUE)[0]?.payload).toEqual({
      name: "nudge-sent",
      data: { nudgeId: 8, senderId: "sender", receiverId: "receiver", senderName: "보낸 사람" },
    });
  });
});
