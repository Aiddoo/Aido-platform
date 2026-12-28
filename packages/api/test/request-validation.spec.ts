import { describe, expect, it } from "vitest";

import {
  broadcastNotificationSchema,
  growthSummaryQuerySchema,
} from "../src/contracts/admin/v1/index.js";
import { parseMemoRequestSchema, parseTodoRequestSchema } from "../src/contracts/ai/v1/index.js";
import { updateProfileSchema } from "../src/contracts/auth/v1/index.js";
import { getDailyCompletionsRangeSchema } from "../src/contracts/daily-completion/v1/index.js";
import { searchUsersQuerySchema, userIdParamSchema } from "../src/contracts/follow/v1/index.js";
import { createInquirySchema } from "../src/contracts/inquiry/v1/index.js";
import {
  getNotificationsQuerySchema,
  registerPushTokenSchema,
  unregisterPushDeviceByTokenSchema,
  unregisterPushTokenQuerySchema,
} from "../src/contracts/notification/v1/index.js";
import {
  getNudgeInteractionsQuerySchema,
  replyToNudgeSchema,
  sendNudgeThanksSchema,
} from "../src/contracts/nudge/v1/index.js";
import { createTodoCategorySchema } from "../src/contracts/todo-category/v1/index.js";
import { getTodoCommentOverviewQuerySchema } from "../src/contracts/todo-comment/v1/index.js";
import {
  createRecurringTodoSchema,
  createTodoItemSchema,
  createTodoSchema,
  todoResourceLimitsQuerySchema,
  toggleTodoCompleteSchema,
  updateTodoScheduleSchema,
  updateTodoTitleSchema,
  updateTodoVisibilitySchema,
} from "../src/contracts/todo/v1/index.js";
import {
  updateMarketingConsentSchema,
  updateMarketingPushConsentSchema,
} from "../src/contracts/user-consent/v1/index.js";
import { updatePreferenceSchema } from "../src/contracts/user-preference/v1/index.js";
import { getForecastQuerySchema, updateLocationSchema } from "../src/contracts/weather/v1/index.js";
import { getWeeklyAchievementsQuerySchema } from "../src/contracts/weekly-achievement/v1/index.js";
import {
  TODO_COMMENT_LIMITS,
  TODO_COMMENT_SORT,
  TODO_IMPORT_LIMITS,
} from "../src/vocabulary/index.js";

const todo = { title: "산책", categoryId: 1, startDate: "2026-03-01" };
const recurring = { ...todo, endDate: "2026-03-31", daysOfWeek: ["MON"] };
const january = { startDate: "2026-01-01", endDate: "2026-01-31" };
const category = { name: "운동", color: "#00FF00" };
const inquiry = { category: "BUG_REPORT", content: "할 일이 가끔 저장되지 않아요." };
const seoul = { latitude: 37.5665, longitude: 126.978 };
const memo = { content: "장보기", categoryId: 1 };
const expoToken = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]";
const pushDevice = { deviceId: "ios_phone", token: expoToken };

describe("요청 계약", () => {
  it("가져오기 한도에서 선택한 카테고리의 순서와 새 카테고리만 고른 경우를 보존한다", () => {
    // Given
    const selected = { categoryIds: [5, 2] };

    // When
    const params = todoResourceLimitsQuerySchema.encode(selected);

    // Then
    expect(params).toEqual({ categoryIds: "5,2" });
    expect(todoResourceLimitsQuerySchema.parse(params)).toEqual(selected);
    expect(todoResourceLimitsQuerySchema.parse({})).toEqual({});
  });

  it.each([
    "",
    "1,",
    "1,,2",
    "1.5",
    "0",
    "-2",
    "2147483648",
    Array.from({ length: TODO_IMPORT_LIMITS.MAX_COLLECTIONS + 1 }, (_, index) => index + 1).join(
      ",",
    ),
  ])("잘못된 카테고리 ID 목록을 거절한다 (%s)", (categoryIds) => {
    // Given
    const input = { categoryIds };

    // When
    const result = todoResourceLimitsQuerySchema.safeParse(input);

    // Then
    expect(result.success).toBe(false);
  });

  it("이전 관리자 공지는 거래성으로 받고 사용자 예약 전용 목적은 공지에 허용하지 않는다", () => {
    // Given
    const notice = { title: "서비스 점검", body: "내일 2시에 점검을 시작합니다." };

    // When
    const original = broadcastNotificationSchema.parse(notice);
    const scheduled = broadcastNotificationSchema.safeParse({
      ...notice,
      purpose: "SCHEDULED_SERVICE",
    });

    // Then
    expect(original.purpose).toBe("TRANSACTIONAL");
    expect(scheduled.success).toBe(false);
  });

  it.each([
    ["할 일 만들기", createTodoSchema, todo],
    ["하루짜리 할 일 만들기", createTodoSchema, { ...todo, endDate: todo.startDate }],
    ["200자 제목", createTodoSchema, { ...todo, title: "가".repeat(200) }],
    ["하루짜리 일정 바꾸기", updateTodoScheduleSchema, { ...january, endDate: january.startDate }],
    ["하루짜리 반복", createRecurringTodoSchema, { ...recurring, endDate: recurring.startDate }],
    [
      "하루짜리 완료 기록 범위",
      getDailyCompletionsRangeSchema,
      { ...january, endDate: "2026-01-01" },
    ],
    ["500자 자연어", parseTodoRequestSchema, { text: "가".repeat(500) }],
    ["메모 분석", parseMemoRequestSchema, memo],
    ["프로필 사진 지우기", updateProfileSchema, { profileImage: null }],
    ["아침 11시", updatePreferenceSchema, { morningReminderHour: 11 }],
    ["저녁 12시", updatePreferenceSchema, { eveningReminderHour: 12 }],
    ["카테고리 만들기", createTodoCategorySchema, category],
    ["문의", createInquirySchema, inquiry],
    ["서울 위치", updateLocationSchema, seoul],
    ["두 글자 검색", searchUsersQuerySchema, { q: "민준" }],
    ["푸시 토큰 등록", registerPushTokenSchema, pushDevice],
    ["토큰으로 기기 해제", unregisterPushDeviceByTokenSchema, pushDevice],
    ["100자 기기 ID", unregisterPushTokenQuerySchema, { deviceId: "d".repeat(100) }],
    ["앞쪽 댓글", getTodoCommentOverviewQuerySchema, { before: "cursor" }],
    ["뒤쪽 댓글", getTodoCommentOverviewQuerySchema, { after: "cursor" }],
    ["기간을 생략한 성장 지표", growthSummaryQuerySchema, {}],
    [
      "90일 성장 지표",
      growthSummaryQuerySchema,
      { cohortFrom: "2026-01-01", cohortTo: "2026-03-31" },
    ],
    ["시작할게요 답장", replyToNudgeSchema, { replyKind: "STARTING" }],
    ["고마워요 답장", replyToNudgeSchema, { replyKind: "THANKFUL" }],
    ["나중에 답장", replyToNudgeSchema, { replyKind: "LATER" }],
  ])("%s 요청을 받는다", (_scenario, schema, input) => {
    // When
    const result = schema.safeParse(input);

    // Then
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it.each([
    ["카테고리 없는 할 일", createTodoSchema, { ...todo, categoryId: undefined }, "categoryId"],
    ["제목 없는 할 일", createTodoSchema, { ...todo, title: undefined }, "title"],
    ["201자 제목", createTodoSchema, { ...todo, title: "가".repeat(201) }, "title"],
    ["날짜가 아닌 시작일", createTodoSchema, { ...todo, startDate: "invalid-date" }, "startDate"],
    ["25시", createTodoSchema, { ...todo, scheduledTime: "25:00" }, "scheduledTime"],
    ["모르는 공개 범위", createTodoSchema, { ...todo, visibility: "INVALID" }, "visibility"],
    [
      "모르는 공개 범위로 바꾸기",
      updateTodoVisibilitySchema,
      { visibility: "INVALID" },
      "visibility",
    ],
    ["완료 여부 없는 완료", toggleTodoCompleteSchema, {}, "completed"],
    ["시작일 없는 일정", updateTodoScheduleSchema, { endDate: "2026-02-01" }, "startDate"],
    [
      "끝이 시작보다 하루 앞선 일정",
      updateTodoScheduleSchema,
      { startDate: "2026-02-15", endDate: "2026-02-14" },
      "endDate",
    ],
    ["제목 없는 제목 바꾸기", updateTodoTitleSchema, {}, "title"],
    ["201자 제목으로 바꾸기", updateTodoTitleSchema, { title: "가".repeat(201) }, "title"],
    [
      "모르는 요일",
      createRecurringTodoSchema,
      { ...recurring, daysOfWeek: ["INVALID"] },
      "daysOfWeek.0",
    ],
    [
      "끝이 시작보다 하루 앞선 반복",
      createRecurringTodoSchema,
      { ...recurring, endDate: "2026-02-28" },
      "endDate",
    ],
    ["빈 하위 할 일", createTodoItemSchema, { title: "" }, "title"],
    ["빈 자연어", parseTodoRequestSchema, { text: "" }, "text"],
    ["자연어 없는 분석", parseTodoRequestSchema, {}, "text"],
    ["501자 자연어", parseTodoRequestSchema, { text: "가".repeat(501) }, "text"],
    ["빈 메모 분석", parseMemoRequestSchema, { ...memo, content: "" }, "content"],
    [
      "카테고리 없는 메모 분석",
      parseMemoRequestSchema,
      { ...memo, categoryId: undefined },
      "categoryId",
    ],
    [
      "시작일 없는 완료 기록",
      getDailyCompletionsRangeSchema,
      { ...january, startDate: undefined },
      "startDate",
    ],
    [
      "종료일 없는 완료 기록",
      getDailyCompletionsRangeSchema,
      { ...january, endDate: undefined },
      "endDate",
    ],
    [
      "빗금으로 적은 날짜",
      getDailyCompletionsRangeSchema,
      { ...january, startDate: "2026/01/01" },
      "startDate",
    ],
    [
      "끝이 시작보다 하루 앞선 완료 기록",
      getDailyCompletionsRangeSchema,
      { startDate: "2026-01-02", endDate: "2026-01-01" },
      "",
    ],
    ["바꿀 칸이 없는 프로필", updateProfileSchema, {}, ""],
    [
      "주소가 아닌 프로필 사진",
      updateProfileSchema,
      { profileImage: "not-a-valid-url" },
      "profileImage",
    ],
    [
      "낮 12시 아침 알림",
      updatePreferenceSchema,
      { morningReminderHour: 12 },
      "morningReminderHour",
    ],
    [
      "낮 11시 저녁 알림",
      updatePreferenceSchema,
      { eveningReminderHour: 11 },
      "eveningReminderHour",
    ],
    ["동의 값 없는 마케팅 동의", updateMarketingConsentSchema, {}, "agreed"],
    ["글자로 보낸 광고 푸시 동의", updateMarketingPushConsentSchema, { agreed: "true" }, "agreed"],
    ["이름 없는 카테고리", createTodoCategorySchema, { ...category, name: undefined }, "name"],
    ["색 없는 카테고리", createTodoCategorySchema, { ...category, color: undefined }, "color"],
    ["HEX가 아닌 색", createTodoCategorySchema, { ...category, color: "not-a-color" }, "color"],
    [
      "Expo 토큰이 아닌 등록",
      registerPushTokenSchema,
      { ...pushDevice, token: "invalid" },
      "token",
    ],
    [
      "Expo 토큰이 아닌 해제",
      unregisterPushDeviceByTokenSchema,
      { ...pushDevice, token: "not-a-token" },
      "token",
    ],
    ["101자 기기 ID", unregisterPushTokenQuerySchema, { deviceId: "d".repeat(101) }, "deviceId"],
    ["모르는 알림 분류", getNotificationsQuerySchema, { category: "INVALID" }, "category"],
    ["모르는 문의 종류", createInquirySchema, { ...inquiry, category: "INVALID" }, "category"],
    ["네 글자 문의", createInquirySchema, { ...inquiry, content: "짧은내용" }, "content"],
    ["나라 밖 위도", updateLocationSchema, { ...seoul, latitude: 50 }, "latitude"],
    ["나라 밖 경도", updateLocationSchema, { ...seoul, longitude: 100 }, "longitude"],
    ["날짜가 아닌 예보일", getForecastQuerySchema, { date: "invalid-date" }, "date"],
    ["해가 없는 주간 달성", getWeeklyAchievementsQuerySchema, {}, "year"],
    ["서버가 만들지 않은 사용자 ID", userIdParamSchema, { userId: "not-a-cuid" }, "userId"],
    ["한 글자 검색", searchUsersQuerySchema, { q: "a" }, "q"],
    [
      "앞뒤를 함께 고른 댓글",
      getTodoCommentOverviewQuerySchema,
      { before: "cursor", after: "cursor" },
      "before",
    ],
    [
      "한도를 넘은 댓글 쪽 크기",
      getTodoCommentOverviewQuerySchema,
      { size: TODO_COMMENT_LIMITS.MAX_PAGE_SIZE + 1 },
      "size",
    ],
    [
      "91일 성장 지표",
      growthSummaryQuerySchema,
      { cohortFrom: "2026-01-01", cohortTo: "2026-04-01" },
      "cohortTo",
    ],
    ["시작일만 있는 성장 지표", growthSummaryQuerySchema, { cohortFrom: "2026-01-01" }, "cohortTo"],
    ["종료일만 있는 성장 지표", growthSummaryQuerySchema, { cohortTo: "2026-01-30" }, "cohortFrom"],
    [
      "끝이 앞선 성장 지표",
      growthSummaryQuerySchema,
      { cohortFrom: "2026-02-01", cohortTo: "2026-01-31" },
      "cohortTo",
    ],
    // 실제 완료로 오해할 수 있어 답장으로 받지 않는다
    ["완료했다는 콕 답장", replyToNudgeSchema, { replyKind: "COMPLETED" }, "replyKind"],
    ["미리보기 경계가 없는 감사", sendNudgeThanksSchema, {}, "throughNudgeId"],
    ["경계가 0인 감사", sendNudgeThanksSchema, { throughNudgeId: 0 }, "throughNudgeId"],
    ["경계가 음수인 감사", sendNudgeThanksSchema, { throughNudgeId: -1 }, "throughNudgeId"],
  ])("%s 요청을 거절한다", (_scenario, schema, input, field) => {
    // When
    const result = schema.safeParse(input);

    // Then
    expect(result.error?.issues[0]?.path.join(".")).toBe(field);
  });

  it.each([
    [
      "생략한 댓글 쿼리",
      getTodoCommentOverviewQuerySchema,
      {},
      { sort: TODO_COMMENT_SORT.LATEST, size: TODO_COMMENT_LIMITS.DEFAULT_PAGE_SIZE },
    ],
    [
      "글자로 온 댓글 쪽 크기",
      getTodoCommentOverviewQuerySchema,
      { size: "1" },
      { sort: TODO_COMMENT_SORT.LATEST, size: 1 },
    ],
    ["생략한 콕 쿼리", getNudgeInteractionsQuerySchema, {}, { direction: "received", limit: 20 }],
    [
      "글자로 온 콕 커서와 개수",
      getNudgeInteractionsQuerySchema,
      { direction: "sent", cursor: "42", limit: "10" },
      { direction: "sent", cursor: 42, limit: 10 },
    ],
  ])("%s를 기본값과 숫자로 읽는다", (_scenario, schema, input, expected) => {
    // When
    const result = schema.parse(input);

    // Then
    expect(result).toEqual(expected);
  });
});
