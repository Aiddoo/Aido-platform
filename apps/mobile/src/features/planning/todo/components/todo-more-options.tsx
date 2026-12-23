import type { TodoPriority } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import {
  ChecklistDuoIcon,
  ClockDuoIcon,
  FlagDuoIcon,
  QueryErrorBoundary,
  RepeatDuoIcon,
  SheetHeaderLayout,
  Text,
  VStack,
} from '@src/shared/ui';
import { Suspense, useState } from 'react';

import type { TodoSchedule } from '../domains/todo-schedule.model';
import type { TodoFormValues } from '../schemas/todo-form.schema';
import { TodoActionRow } from './todo-action-row';
import { TodoPriorityPicker } from './todo-priority-picker';
import { TodoRepeatPicker } from './todo-repeat-picker';
import { TodoTimePicker, type TodoTimeValue } from './todo-time-picker';

export type TodoMoreChange =
  | { type: 'time'; time: TodoTimeValue }
  | { type: 'repeat'; repeat: Pick<TodoSchedule, 'startDate' | 'repeat'> }
  | { type: 'priority'; priority: TodoPriority }
  | { type: 'subTodos' };

interface TodoMoreOptionsProps {
  value: TodoSchedule & Pick<TodoFormValues, 'priority' | 'reminderMinutes'>;
  canChangeRepeat: boolean;
  /** 하위 할 일을 함께 쓰는 곳(만들기 창)만 그 줄을 보인다 */
  hasSubTodos: boolean;
  onChange: (change: TodoMoreChange) => void;
}

/** 칩 줄에서 뺀 덜 쓰는 값. 고른 줄의 고르기 화면을 같은 시트에서 이어 보여 시트를 닫고 다시 열지 않는다 */
export function TodoMoreOptions({
  value,
  canChangeRepeat,
  hasSubTodos,
  onChange,
}: TodoMoreOptionsProps) {
  const { t } = useTranslation('todo');
  const [option, setOption] = useState<'time' | 'repeat' | 'priority' | null>(null);
  const showOptions = () => setOption(null);

  if (option === 'time') {
    return (
      <QueryErrorBoundary fallback={TodoTimePicker.Error}>
        <Suspense fallback={<TodoTimePicker.Loading />}>
          <TodoTimePicker
            isRecurring={value.repeat != null}
            value={value}
            onChange={(time) => onChange({ type: 'time', time })}
            onCancel={showOptions}
          />
        </Suspense>
      </QueryErrorBoundary>
    );
  }
  if (option === 'repeat') {
    return (
      <TodoRepeatPicker
        value={{ startDate: value.startDate, repeat: value.repeat }}
        onChange={(repeat) => onChange({ type: 'repeat', repeat })}
        onCancel={showOptions}
      />
    );
  }
  if (option === 'priority') {
    return (
      <TodoPriorityPicker
        value={value.priority ?? 'NONE'}
        onChange={(priority) => onChange({ type: 'priority', priority })}
        onCancel={showOptions}
      />
    );
  }

  return (
    <SheetHeaderLayout
      gap={16}
      header={
        <Text size="b2" weight="semibold" tone="neutral" shade={8} className="text-center">
          {t('chip.more')}
        </Text>
      }
    >
      <VStack gap={8}>
        <TodoActionRow
          Icon={ClockDuoIcon}
          label={t('actions.changeTime')}
          hasArrow
          onPress={() => setOption('time')}
          testID="todo-more-time"
        />
        {canChangeRepeat && (
          <TodoActionRow
            Icon={RepeatDuoIcon}
            label={t('chip.repeat')}
            hasArrow
            onPress={() => setOption('repeat')}
            testID="todo-more-repeat"
          />
        )}
        <TodoActionRow
          Icon={FlagDuoIcon}
          label={t('priority.title')}
          hasArrow
          onPress={() => setOption('priority')}
          testID="todo-more-priority"
        />
        {hasSubTodos && (
          <TodoActionRow
            Icon={ChecklistDuoIcon}
            label={t('add.subTodos')}
            onPress={() => onChange({ type: 'subTodos' })}
            testID="todo-more-sub-todos"
          />
        )}
      </VStack>
    </SheetHeaderLayout>
  );
}
