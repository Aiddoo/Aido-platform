import { titleScheduleSchema } from '@src/features/planning/todo/domains/title-schedule.model';
import { todoComposerFormSchema } from '@src/features/planning/todo/schemas/todo-form.schema';
import { z } from 'zod';

/** 할 일 만들기 폼. 고치기와 같은 칸에 만들 때만 쓰는 칸을 더한다 */
export const todoCreateFormSchema = todoComposerFormSchema.extend({
  /** 함께 만들 하위 할 일. 빈 줄은 저장할 때 버린다 */
  subTodoTitles: z.array(z.string()),
  /** 제목에서 읽은 일정. 쓴 순간의 뜻("내일")을 지키려고 값으로 둔다 */
  titleSchedule: titleScheduleSchema.nullable(),
  /** 날짜·시간·반복을 직접 골라 더는 읽지 않는 제목 글 */
  ignoredTitleTexts: z.array(z.string()),
});

export type TodoCreateFormValues = z.infer<typeof todoCreateFormSchema>;
