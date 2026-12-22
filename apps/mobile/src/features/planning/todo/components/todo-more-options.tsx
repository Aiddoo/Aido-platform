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
import { match } from 'ts-pattern';

import type { TodoSchedule } from '../domains/todo-schedule.model';
import type { TodoComposerFormValues } from '../schemas/todo-form.schema';
import { TodoActionRow } from './todo-action-row';
import { TodoPriorityPicker } from './todo-priority-picker';
import { TodoRepeatPicker } from './todo-repeat-picker';
import { TodoTimePicker, type TodoTimeValue } from './todo-time-picker';

export type TodoMoreChange =
  | { type: 'time'; time: TodoTimeValue }
  | { type: 'repeat'; repeat: Pick<TodoSchedule, 'startDate' | 'repeat'> }
  | { type: 'priority'; priority: TodoPriority }
  | { type: 'subTodos' };

type TodoMoreOption = Exclude<TodoMoreChange['type'], 'subTodos'>;

interface TodoMoreOptionsProps {
  value: TodoSchedule & Pick<TodoComposerFormValues, 'priority' | 'reminderMinutes'>;
  onChange: (change: TodoMoreChange) => void;
}

/** 칩 줄에서 뺀 덜 쓰는 값. 고른 줄의 고르기 화면을 같은 시트에서 이어 보여 시트를 닫고 다시 열지 않는다 */
export function TodoMoreOptions({ value, onChange }: TodoMoreOptionsProps) {
  const [option, setOption] = useState<TodoMoreOption | null>(null);
  const showOptions = () => setOption(null);

  return match(option)
    .with(null, () => (
      <TodoMoreOptions.Menu
        onOptionSelect={setOption}
        onSubTodosPress={() => onChange({ type: 'subTodos' })}
      />
    ))
    .with('time', () => (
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
    ))
    .with('repeat', () => (
      <TodoRepeatPicker
        value={{ startDate: value.startDate, repeat: value.repeat }}
        onChange={(repeat) => onChange({ type: 'repeat', repeat })}
        onCancel={showOptions}
      />
    ))
    .with('priority', () => (
      <TodoPriorityPicker
        value={value.priority}
        onChange={(priority) => onChange({ type: 'priority', priority })}
        onCancel={showOptions}
      />
    ))
    .exhaustive();
}

interface TodoMoreOptionsMenuProps {
  onOptionSelect: (option: TodoMoreOption) => void;
  onSubTodosPress: () => void;
}

TodoMoreOptions.Menu = function Menu({
  onOptionSelect,
  onSubTodosPress,
}: TodoMoreOptionsMenuProps) {
  const { t } = useTranslation('todo');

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
          onPress={() => onOptionSelect('time')}
          testID="todo-more-time"
        />
        <TodoActionRow
          Icon={RepeatDuoIcon}
          label={t('chip.repeat')}
          hasArrow
          onPress={() => onOptionSelect('repeat')}
          testID="todo-more-repeat"
        />
        <TodoActionRow
          Icon={FlagDuoIcon}
          label={t('priority.title')}
          hasArrow
          onPress={() => onOptionSelect('priority')}
          testID="todo-more-priority"
        />
        <TodoActionRow
          Icon={ChecklistDuoIcon}
          label={t('add.subTodos')}
          onPress={onSubTodosPress}
          testID="todo-more-sub-todos"
        />
      </VStack>
    </SheetHeaderLayout>
  );
};
