import { TodoTimePushNotice } from '@src/features/notification/components/todo-time-push-notice';
import { useAskPushPermissionOnTodoTime } from '@src/features/notification/hooks/use-ask-push-permission-on-todo-time';
import {
  TodoScheduleChips,
  type TodoScheduleChipsProps,
  type TodoScheduleChipsValue,
} from '@src/features/planning/todo/components/todo-schedule-chips';
import { isReminderTurnedOff } from '@src/features/planning/todo/domains/todo-reminder.model';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import type {
  TodoComposerFormValues,
  TodoFormValues,
} from '@src/features/planning/todo/schemas/todo-form.schema';
import { VStack } from '@src/shared/ui';
import type { ReactNode } from 'react';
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

export function TodoComposerChips<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  ...props
}: TodoScheduleChipsProps<TValue>) {
  return (
    <TodoComposerChips.TimePushPrompt value={value} onChange={onChange}>
      {(handleChange) => <TodoScheduleChips {...props} value={value} onChange={handleChange} />}
    </TodoComposerChips.TimePushPrompt>
  );
}

interface TimePushPromptProps<TValue extends TodoScheduleChipsValue> {
  value: TValue;
  onChange: (value: TValue) => void;
  /** 감싼 칩 줄. 받은 `onChange`를 칩에 넘겨야 알림 권한을 묻는다 */
  children: (onChange: (value: TValue) => void) => ReactNode;
}

/** 시간을 정하면 알림 권한을 묻고, 꺼져 있으면 칩 줄 아래에 알린다 */
TodoComposerChips.TimePushPrompt = function TimePushPrompt<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  children,
}: TimePushPromptProps<TValue>) {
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

  return (
    <VStack gap={8}>
      {children(handleChange)}
      <TodoTimePushNotice
        isTimed={
          !isReminderTurnedOff(value.reminderMinutes) &&
          TodoSchedulePolicy.findScheduledTime(value) != null
        }
      />
    </VStack>
  );
};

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
