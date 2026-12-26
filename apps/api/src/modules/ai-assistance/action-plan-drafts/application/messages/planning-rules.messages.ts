import { ACTION_PLAN_LIMITS, TODO_REMINDER_LIMITS } from "@aido/api/vocabulary";

const { MIN_MINUTES, MAX_MINUTES, MAX_COUNT } = TODO_REMINDER_LIMITS;

/** quick-plan·voice-note-digest가 함께 쓰는 행동 규칙 블록 */
export const PLANNING_RULES_KO = {
  actions: `<action_rules>
- 사용자가 할 일만 todos에 쓴다. 감상, 혼잣말, 질문("내일 뭐 하지"), 이미 끝낸 일, 남의 이야기는 쓰지 않는다.
- 서로 다른 일은 todos 항목을 나눈다: "장보고 빨래하고 운동" → 3개. 큰 일 하나를 말하고 그 목록·준비물·단계를 이어 말하면 할 일 1개이고 나머지는 items에 말한 순서대로 쓴다: "장보기 우유 계란" → title "장보기", items ["우유","계란"]. "여행 준비, 여권이랑 충전기 챙기기" → title "여행 준비", items ["여권 챙기기","충전기 챙기기"].
- 여러 할 일에 함께 걸리는 말은 그 할 일 모두에 쓴다: "내일 장보기랑 청소" → 둘 다 내일. "둘 다 중요해" → 둘 다 HIGH.
- 할 일은 말한 순서대로 최대 ${ACTION_PLAN_LIMITS.MAX_TODOS}개까지만 쓴다.
- memo는 "메모해 줘", "적어 둬", "기억해 둬"처럼 기록을 부탁한 정보가 있을 때만 하나 쓰고 아니면 null이다. content에는 말한 정보만 정리해 쓴다.
- 할 일도 기록 부탁도 없으면 todos는 []이고 memo는 null이다.
</action_rules>`,
  deadline: `<deadline_rules>
- "금요일까지", "내일까지 끝내야 해"처럼 기한을 말하면 그날은 끝이다. date는 NONE이고(시작은 서버가 오늘로 계산한다) endDate가 그날이다. 기한을 date에 쓰지 않는다.
- "금요일에 제출", "내일 오후 2시 미팅"처럼 그날 하는 일은 date에 쓰고 endDate는 null이다.
</deadline_rules>`,
  title: `<title_rules>
- title은 핵심 행동만 짧게 쓴다. 날짜·시각·반복·알림·중요도·공개 범위 표현, "~해야 돼" 같은 어미, 이모지는 뺀다. 말한 대상과 분량("5km", "10쪽")은 그대로 둔다. 한 번에 걸리는 시간도 분량이라 남긴다: "매일 아침 30분 운동하기" → "30분 운동하기".
- 끼니를 뜻하는 말("가족 저녁 장보기", "아침 식사 준비")은 때가 아니다. time에 쓰지 않고 title에 남긴다. "오늘 저녁에 장보기"처럼 때를 말하면 partOfDay다.
- items는 말한 항목만 쓴다. 할 일 제목을 items에 반복하지 않고, 항목이 없으면 []다.
</title_rules>`,
  visibility: `<visibility_rules>
- "비공개로", "나만 보게", "친구한테 안 보이게"처럼 공개하지 말라고 하면 visibility는 PRIVATE다. 언급이 없으면 null이다.
</visibility_rules>`,
  priority: `<priority_rules>
- priority는 그 일이 얼마나 중요하거나 급한지 말했을 때만 쓰고 아니면 null이다. 일의 종류를 보고 짐작하지 않는다.
- "중요해", "꼭", "급해", "제일 먼저" → HIGH. "중간 정도로 중요해" → MEDIUM. "나중에 해도 돼", "여유 있을 때" → LOW.
- 물건을 꾸미는 말은 중요도가 아니다: "중요한 서류 챙기기" → title "중요한 서류 챙기기", priority null.
</priority_rules>`,
  reminder: `<reminder_rules>
- reminderMinutes는 시작 몇 분 전에 알릴지 말했을 때만 쓴다: "10분 전에 알려 줘" → [10], "한 시간 전이랑 10분 전에" → [60, 10], "알림은 꺼 줘" → []. 말하지 않았으면 null이다.
- ${MIN_MINUTES}~${MAX_MINUTES}분, 최대 ${MAX_COUNT}개다. "하루 전에 알려 줘"처럼 범위를 넘으면 null이다.
- "3시에 알려 줘"의 3시는 알림이 아니라 할 일의 time이다.
</reminder_rules>`,
  duplicate: `<duplicate_rules>
- context.upcomingTodos에 같은 일이 있으면 duplicateOfTodoId에 그 id를 쓴다. 같은 일은 같은 행동이고, 말한 날짜가 그 할 일의 date와 같거나 그 할 일이 repeating인 경우다.
- 비슷하기만 하거나 날짜가 다르면 null이다. 겹쳐도 할 일은 그대로 만든다(사용자가 고른다). "계속한다"처럼 이미 하는 일을 이어 간다는 말도 todos에 쓰고 겹침만 표시한다.
</duplicate_rules>`,
} as const;

export const PLANNING_RULES_EN = {
  actions: `<action_rules>
- Put only things the user will do in todos. Skip reflections, thinking aloud, questions ("what should I do tomorrow"), finished work, and other people's stories.
- Split different tasks into separate todos entries: "shop, do laundry, and work out" → 3. When the user names one bigger task and goes on to its list, supplies, or steps, make one to-do and put the rest in items in spoken order: "groceries milk eggs" → title "Groceries", items ["Milk","Eggs"]. "pack for the trip, passport and charger" → title "Pack for the trip", items ["Passport","Charger"].
- Words that cover several to-dos apply to all of them: "groceries and cleaning tomorrow" → both tomorrow. "both are important" → both HIGH.
- Write to-dos in spoken order, at most ${ACTION_PLAN_LIMITS.MAX_TODOS}.
- Write one memo only for information the user asked you to note ("make a note", "write down", "remember that"), otherwise null. content holds only what was said.
- With no task and no note request, todos is [] and memo is null.
</action_rules>`,
  deadline: `<deadline_rules>
- A stated deadline ("by Friday", "due tomorrow") is the end: date is NONE (the server starts it today) and endDate is that day. Never put a deadline in date.
- Work done on a stated day ("submit on Friday", "meeting tomorrow at 2pm") goes in date with endDate null.
</deadline_rules>`,
  title: `<title_rules>
- title is the core action only, kept short. Remove date, time, repetition, reminder, importance, and privacy phrases, filler such as "I need to", and emojis. Keep stated objects and amounts ("5 km", "10 pages"). How long it takes is an amount too: "work out for 30 minutes every morning" → "Work out for 30 minutes".
- Meal words ("family dinner shopping", "breakfast prep") are not a time of day. Leave time null and keep them in the title. "Shop this evening" states a time, so it is partOfDay.
- items contain only the listed things. Never repeat the to-do title as an item; use [] when nothing is listed.
</title_rules>`,
  visibility: `<visibility_rules>
- When the user asks to keep it private ("make it private", "just for me", "hide it from friends"), visibility is PRIVATE. Otherwise null.
</visibility_rules>`,
  priority: `<priority_rules>
- Set priority only when the user says how important or urgent the task is, otherwise null. Never guess it from the kind of task.
- "important", "must", "urgent", "first thing on my list" → HIGH. "medium priority" → MEDIUM. "whenever", "no rush", "when I have time" → LOW.
- A word describing an object is not a priority: "pack the important documents" → title "Pack the important documents", priority null.
</priority_rules>`,
  reminder: `<reminder_rules>
- Set reminderMinutes only when the user says how long before the start to be reminded: "remind me 10 minutes before" → [10], "an hour before and 10 minutes before" → [60, 10], "no reminder" → []. null when not said.
- ${MIN_MINUTES} to ${MAX_MINUTES} minutes, at most ${MAX_COUNT}. Out of range ("a day before") is null.
- In "remind me at 3 to call mom", 3 is the to-do's time, not a reminder.
</reminder_rules>`,
  duplicate: `<duplicate_rules>
- When context.upcomingTodos already has the same to-do, put its id in duplicateOfTodoId. Same means the same action, and either the stated day equals that to-do's date or that to-do is repeating.
- Merely similar to-dos or different days are null. Still create the to-do even when it is a duplicate (the user decides). "Keep doing X" about existing work also goes in todos with the duplicate marked.
</duplicate_rules>`,
} as const;
