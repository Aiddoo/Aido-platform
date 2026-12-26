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

export type TodoMoreOption = TodoMoreChange['type'];

export const TODO_MORE_OPTION_ROWS = {
  time: { labelKey: 'actions.changeTime', Icon: ClockDuoIcon, testID: 'todo-more-time' },
  repeat: { labelKey: 'chip.repeat', Icon: RepeatDuoIcon, testID: 'todo-more-repeat' },
  priority: { labelKey: 'priority.title', Icon: FlagDuoIcon, testID: 'todo-more-priority' },
  subTodos: { labelKey: 'add.subTodos', Icon: ChecklistDuoIcon, testID: 'todo-more-sub-todos' },
} as const satisfies Record<TodoMoreOption, unknown>;

type PickedOption = Exclude<TodoMoreOption, 'subTodos'>;

interface TodoMoreOptionsProps {
  options: readonly TodoMoreOption[];
  value: TodoSchedule & Pick<TodoComposerFormValues, 'priority' | 'reminderMinutes'>;
  onChange: (change: TodoMoreChange) => void;
}

/** 칩 줄에서 뺀 덜 쓰는 값. 고른 줄의 고르기 화면을 같은 시트에서 이어 보여 시트를 닫고 다시 열지 않는다 */
export function TodoMoreOptions({ options, value, onChange }: TodoMoreOptionsProps) {
  const [picked, setPicked] = useState<PickedOption | null>(null);
  const showOptions = () => setPicked(null);

  return match(picked)
    .with(null, () => (
      <TodoMoreOptions.Menu
        options={options}
        onOptionSelect={(option) =>
          option === 'subTodos' ? onChange({ type: 'subTodos' }) : setPicked(option)
        }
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
  options: readonly TodoMoreOption[];
  onOptionSelect: (option: TodoMoreOption) => void;
}

function TodoMoreOptionsMenu({ options, onOptionSelect }: TodoMoreOptionsMenuProps) {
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
        {options.map((option) => {
          const { labelKey, Icon, testID } = TODO_MORE_OPTION_ROWS[option];

          return (
            <TodoActionRow
              key={option}
              Icon={Icon}
              label={t(labelKey)}
              // 하위 할 일은 다음 고르기 없이 작성 창으로 돌아간다
              hasArrow={option !== 'subTodos'}
              onPress={() => onOptionSelect(option)}
              testID={testID}
            />
          );
        })}
      </VStack>
    </SheetHeaderLayout>
  );
}
TodoMoreOptions.Menu = TodoMoreOptionsMenu;
