import { TodoTimePushNotice } from '@src/features/notification/components/todo-time-push-notice';
import { useAskPushPermissionOnTodoTime } from '@src/features/notification/hooks/use-ask-push-permission-on-todo-time';
import { TodoComposerBar } from '@src/features/planning/todo/components/todo-composer-bar';
import type { TodoMoreOption } from '@src/features/planning/todo/components/todo-more-options';
import {
  TodoScheduleChips,
  type TodoScheduleChipsValue,
} from '@src/features/planning/todo/components/todo-schedule-chips';
import { isReminderTurnedOff } from '@src/features/planning/todo/domains/todo-reminder.model';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import type {
  TodoComposerFormValues,
  TodoFormValues,
} from '@src/features/planning/todo/schemas/todo-form.schema';
import { VStack } from '@src/shared/ui';
import type { ComponentProps, ReactNode } from 'react';
import type { UseFormSetValue } from 'react-hook-form';

// 제목을 뺀 할 일 폼의 모든 칸이다. 칩 줄 값과 같은 순서로 읽는다
export const TODO_COMPOSER_CHIP_FIELDS = [
  'startDate',
  'endDate',
  'scheduledTime',
  'isAllDay',
  'repeat',
  'visibility',
  'priority',
  'reminderMinutes',
  'categoryId',
] as const;

interface TodoComposerChipsProps<TValue extends TodoScheduleChipsValue> extends ComponentProps<
  typeof TodoScheduleChips<TValue>
> {
  /** 하위 할 일을 함께 쓸 수 있는 창이다. "더 보기"에서 고르면 부른다 */
  onSubTodosPress?: () => void;
  /** 줄 끝의 저장·말하기 버튼 */
  children: ReactNode;
}

/** 할 일을 쓰고 고치는 창의 맨 아래 줄. 시간을 정하면 알림 권한을 묻고, 꺼져 있으면 줄 위에 알린다 */
export function TodoComposerChips<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
  isSeriesOccurrence,
  canChangeRepeat = true,
  onSubTodosPress,
  children,
}: TodoComposerChipsProps<TValue>) {
  const askPushPermission = useAskPushPermissionOnTodoTime();

  const handleChange = (next: TValue) => {
    onChange(next);
    if (
      (TodoSchedulePolicy.hasTimeChanged(next, value) ||
        isReminderTurnedOff(value.reminderMinutes)) &&
      !isReminderTurnedOff(next.reminderMinutes) &&
      TodoSchedulePolicy.findScheduledTime(next) != null
    ) {
      askPushPermission();
    }
  };

  const field = { value, onChange: handleChange, onPickerCloseStart };
  const moreOptions: TodoMoreOption[] = [
    'time',
    ...(canChangeRepeat ? (['repeat'] as const) : []),
    'priority',
    ...(onSubTodosPress == null ? [] : (['subTodos'] as const)),
  ];

  return (
    <VStack gap={8}>
      <TodoTimePushNotice
        isTimed={
          !isReminderTurnedOff(value.reminderMinutes) &&
          TodoSchedulePolicy.findScheduledTime(value) != null
        }
      />
      <TodoComposerBar
        chips={
          <TodoScheduleChips
            {...field}
            isSeriesOccurrence={isSeriesOccurrence}
            canChangeRepeat={canChangeRepeat}
          />
        }
        more={
          <TodoScheduleChips.More
            {...field}
            options={moreOptions}
            onSubTodosPress={onSubTodosPress}
          />
        }
      >
        {children}
      </TodoComposerBar>
    </VStack>
  );
}

// 칩 하나가 여러 칸을 함께 바꾼다(날짜를 옮기면 반복 끝도). 고친 칸으로 표시해 수정 폼이 다시 받은 할 일로 맞출 때 덮지 않게 한다
export function setTodoComposerChipFields(
  setValue: UseFormSetValue<TodoFormValues> | UseFormSetValue<TodoComposerFormValues>,
  next: TodoScheduleChipsValue,
) {
  const options = { shouldDirty: true };
  setValue('startDate', next.startDate, options);
  setValue('endDate', next.endDate, options);
  setValue('scheduledTime', next.scheduledTime, options);
  setValue('isAllDay', next.isAllDay, options);
  setValue('repeat', next.repeat, options);
  // 메모 옮기기 폼은 두 칸을 비운 채 시작한다. 서버도 빈 칸을 이 값으로 읽는다
  setValue('priority', next.priority ?? 'NONE', options);
  setValue('reminderMinutes', next.reminderMinutes ?? null, options);
  setValue('visibility', next.visibility, options);
  setValue('categoryId', next.categoryId, options);
}
