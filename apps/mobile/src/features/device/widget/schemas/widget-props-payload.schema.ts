import { z } from 'zod';

import { widgetSnapshotStatusSchema } from '../domains/widget-snapshot.model';

export const widgetTodoPropsSchema = z.object({
  id: z.int().positive().optional(),
  title: z.string(),
  completed: z.boolean(),
  color: z.string(),
  /** `color`로 채운 도장 위의 체크 색 */
  checkColor: z.string().optional(),
  timeLabel: z.string().optional(),
  destination: z.string().optional(),
});
export type WidgetTodoProps = z.infer<typeof widgetTodoPropsSchema>;

// iOS는 앱을 업데이트하고 첫 동기화까지 새 모양이 1.19.0이 남긴 props를 읽는다. 그때 없던 칸은 optional이다
const widgetPropsSchema = z.object({
  state: widgetSnapshotStatusSchema,
  totalTodos: z.number(),
  completedTodos: z.number(),
  isComplete: z.boolean(),
  /** 남은 수를 크게 적고 앞뒤 말을 따로 둔다. label은 한 문장이다 */
  remaining: z
    .object({ lead: z.string(), count: z.string(), tail: z.string(), label: z.string() })
    .optional(),
  topTodos: z.array(widgetTodoPropsSchema),
  addTodoLabel: z.string().optional(),
  openAppUrl: z.string().optional(),
  addTodoUrl: z.string().optional(),
  progressTitle: z.string(),
  allDoneLabel: z.string(),
  allDoneCta: z.string().optional(),
  stateTitle: z.string(),
  stateCta: z.string(),
  /** iOS만 쓴다. 앱이 위젯 폴더에 옮겨 둔 고양이 그림이고, 옮기지 못했으면 그림 없이 그린다 */
  catImageUri: z.string().optional(),
  // iOS 첫 동기화 전: stateTitle·stateCta가 위젯 번들 Localizable.strings의 영어 키다
  localizeStateCopy: z.boolean().optional(),
});
export type WidgetProps = z.infer<typeof widgetPropsSchema>;
