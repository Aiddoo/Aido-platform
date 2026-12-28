import { describe, expect, it } from "vitest";

import { getAiReportsQuerySchema } from "../src/contracts/ai/v1/index.js";
import { getCheersQuerySchema } from "../src/contracts/cheer/v1/index.js";
import { getFollowsQuerySchema, getFriendsQuerySchema } from "../src/contracts/follow/v1/index.js";
import { getInvitedFriendsQuerySchema } from "../src/contracts/invite/v1/index.js";
import { getMemosQuerySchema } from "../src/contracts/memo/v1/index.js";
import { getNotificationsQuerySchema } from "../src/contracts/notification/v1/index.js";
import {
  getNudgeInteractionsQuerySchema,
  getNudgesQuerySchema,
} from "../src/contracts/nudge/v1/index.js";
import {
  getTodoCommentRepliesQuerySchema,
  getTodoCommentThreadsQuerySchema,
} from "../src/contracts/todo-comment/v2/index.js";
import { getTodosQuerySchema, searchTodosQuerySchema } from "../src/contracts/todo/v1/index.js";
import { getBlockedUsersQuerySchema } from "../src/contracts/user-block/v1/index.js";
import { getWeeklyAchievementsQuerySchema } from "../src/contracts/weekly-achievement/v1/index.js";

// 출시된 앱이 이 값으로 요청하므로 상수를 읽지 않고 숫자로 고정한다
const LIST_QUERIES = [
  { list: "할 일", schema: getTodosQuerySchema, key: "size", fallback: 20, max: 200 },
  { list: "메모", schema: getMemosQuerySchema, key: "size", fallback: 20, max: 200 },
  { list: "친구", schema: getFriendsQuerySchema, key: "limit", fallback: 20, max: 50 },
  { list: "친구 요청", schema: getFollowsQuerySchema, key: "limit", fallback: 20, max: 50 },
  {
    list: "초대한 친구",
    schema: getInvitedFriendsQuerySchema,
    key: "limit",
    fallback: 20,
    max: 50,
  },
  { list: "차단", schema: getBlockedUsersQuerySchema, key: "limit", fallback: 20, max: 50 },
  { list: "응원", schema: getCheersQuerySchema, key: "limit", fallback: 20, max: 50 },
  { list: "콕", schema: getNudgesQuerySchema, key: "limit", fallback: 20, max: 50 },
  {
    list: "주고받은 콕",
    schema: getNudgeInteractionsQuerySchema,
    key: "limit",
    fallback: 20,
    max: 50,
  },
  { list: "알림함", schema: getNotificationsQuerySchema, key: "limit", fallback: 20, max: 50 },
  { list: "리포트", schema: getAiReportsQuerySchema, key: "limit", fallback: 10, max: 50 },
  { list: "댓글", schema: getTodoCommentThreadsQuerySchema, key: "size", fallback: 30, max: 50 },
  { list: "답글", schema: getTodoCommentRepliesQuerySchema, key: "size", fallback: 10, max: 50 },
] as const;

describe("목록 한 쪽의 크기", () => {
  it.each(LIST_QUERIES)("$list 목록은 1개부터 [$max]개까지 받는다", ({ schema, key, max }) => {
    // Given
    const sizes = [0, 1, max, max + 1].map(String);

    // When
    const accepted = sizes.map((size) => schema.safeParse({ [key]: size }).success);

    // Then
    expect(accepted).toEqual([false, true, true, false]);
  });

  it.each(LIST_QUERIES)(
    "$list 목록은 크기를 생략하면 [$fallback]개다",
    ({ schema, key, fallback }) => {
      // Given
      const query = {};

      // When
      const parsed = schema.parse(query);

      // Then
      expect(parsed).toHaveProperty(key, fallback);
    },
  );

  it("할 일 검색도 할 일 목록과 같은 크기를 쓴다", () => {
    // Given
    const sizes = [0, 1, 200, 201];

    // When
    const accepted = sizes.map(
      (size) => searchTodosQuerySchema.safeParse({ q: "운동", size }).success,
    );

    // Then
    expect(accepted).toEqual([false, true, true, false]);
  });

  it("주간 달성 목록은 1개부터 200개까지 받고 생략하면 20개다", () => {
    // Given
    const sizes = [0, 1, 200, 201];

    // When
    const accepted = sizes.map(
      (size) => getWeeklyAchievementsQuerySchema.safeParse({ year: 2026, size }).success,
    );
    const { size: fallback } = getWeeklyAchievementsQuerySchema.parse({ year: 2026 });

    // Then
    expect(accepted).toEqual([false, true, true, false]);
    expect(fallback).toBe(20);
  });
});
