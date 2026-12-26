import { z } from 'zod';

const widgetTodoPropsSchema = z.object({
  title: z.string(),
  completed: z.boolean(),
  color: z.string(),
  /** `color`로 채운 도장 위의 체크 색 */
  checkColor: z.string(),
  timeLabel: z.string().optional(),
  destination: z.string(),
});
export type WidgetTodoProps = z.infer<typeof widgetTodoPropsSchema>;

const widgetPropsSchema = z.object({
  /** 목록·달력 대신 보이는 한마디. 있으면 이것만 그린다. short는 잠금 화면의 동그라미에 넣는 한 낱말이다 */
  notice: z
    .object({
      kind: z.enum(['allDone', 'empty', 'loggedOut', 'stale']),
      title: z.string(),
      cta: z.string(),
      short: z.string(),
    })
    .optional(),
  openAppUrl: z.string().optional(),
  addTodo: z.object({ url: z.string(), label: z.string() }).optional(),
  /** 앱이 위젯 폴더에 옮겨 둔 고양이. 옮기지 못했으면 그림 없이 그린다 */
  catImageUri: z.string().optional(),
});

const todayWidgetPropsSchema = widgetPropsSchema.extend({
  kind: z.literal('today'),
  /** 남은 수를 크게 적고 앞뒤 말을 따로 둔다. label은 읽어 줄 한 문장, short는 잠금 화면의 짧은 말이다 */
  remaining: z.object({
    lead: z.string(),
    count: z.string(),
    tail: z.string(),
    label: z.string(),
    short: z.string(),
  }),
  completedCount: z.int(),
  totalCount: z.int(),
  /** 남은 것이 시각 순서로 먼저, 끝낸 것이 뒤다 */
  todos: z.array(widgetTodoPropsSchema),
});
export type TodayWidgetProps = z.infer<typeof todayWidgetPropsSchema>;

const calendarWidgetDaySchema = z.object({
  date: z.string(),
  dayLabel: z.string(),
  /** outside 다른 달이라 비워 둠, complete 다 한 날, remaining 오늘부터 할 일이 남은 날, plain 나머지 */
  tone: z.enum(['outside', 'complete', 'remaining', 'plain']),
  isToday: z.boolean(),
  /** 같은 줄의 앞날·뒷날도 다 한 날이라 띠를 잇는다 */
  joinsPrevious: z.boolean(),
  joinsNext: z.boolean(),
});
export type CalendarWidgetDay = z.infer<typeof calendarWidgetDaySchema>;

const calendarWidgetPropsSchema = widgetPropsSchema.extend({
  kind: z.literal('calendar'),
  monthLabel: z.string(),
  longMonthLabel: z.string(),
  weekdayLabels: z.array(z.string()),
  weeks: z.array(z.array(calendarWidgetDaySchema)),
  /** 오늘이 든 주. 잠금 화면이 쓰고, 옆 달의 날도 비우지 않는다 */
  thisWeek: z.array(calendarWidgetDaySchema),
  /** 이번 달에 다 한 날. 없으면 실타래를 그리지 않는다 */
  completeDays: z.object({ count: z.string(), label: z.string() }).optional(),
  summary: z.string(),
  streakLabel: z.string().optional(),
  nextTodo: widgetTodoPropsSchema.optional(),
  /** 다음 할 일이 없을 때 그 자리에 적는 말 */
  footnote: z.string(),
});
export type CalendarWidgetProps = z.infer<typeof calendarWidgetPropsSchema>;

/** past 지난날, upcoming 앞날, complete 다 한 날, today 오늘을 두르는 고리 */
const yearDotToneSchema = z.enum(['past', 'upcoming', 'complete', 'today']);
export type YearDotTone = z.infer<typeof yearDotToneSchema>;

const yearWidgetPropsSchema = widgetPropsSchema.extend({
  kind: z.literal('year'),
  countLabel: z.string(),
  caption: z.string(),
  months: z.array(
    z.object({
      label: z.string(),
      isCurrent: z.boolean(),
      /** 아래에서 위로 겹치는 점 그림. 색은 위젯이 입힌다 */
      dots: z.array(z.object({ tone: yearDotToneSchema, uri: z.string() })),
    }),
  ),
  /** 여섯 달만 보이는 위젯이 시작하는 달의 자리 */
  recentMonthIndex: z.int(),
});
export type YearWidgetProps = z.infer<typeof yearWidgetPropsSchema>;

export type AnyWidgetProps = TodayWidgetProps | CalendarWidgetProps | YearWidgetProps;
