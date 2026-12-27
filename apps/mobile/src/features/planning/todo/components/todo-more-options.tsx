import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ChecklistDuoIcon,
  ClockDuoIcon,
  FlagDuoIcon,
  QueryErrorBoundary,
  RepeatDuoIcon,
  SettingsListGroup,
  SheetHeaderLayout,
  Text,
} from '@src/shared/ui';
import { Suspense, useState } from 'react';
import { match } from 'ts-pattern';

import {
  type TodoRepeatChoice,
  type TodoSchedule,
  TodoSchedulePolicy,
} from '../domains/todo-schedule.model';
import type { TodoComposerFormValues } from '../schemas/todo-form.schema';
import { TodoPriorityPicker } from './todo-priority-picker';
import { TodoRepeatPicker } from './todo-repeat-picker';
import { TodoTimePicker } from './todo-time-picker';

export type TodoMoreOption = 'time' | 'repeat' | 'priority';
/** 하위 할 일은 값을 고르지 않고 작성 창에서 쓰러 간다 */
type TodoMoreRow = TodoMoreOption | 'subTodos';

export type TodoMoreValue = TodoSchedule &
  TodoRepeatChoice &
  Pick<TodoComposerFormValues, 'priority' | 'reminderMinutes'>;

export const TODO_MORE_OPTION_ROWS = {
  time: { labelKey: 'actions.changeTime', Icon: ClockDuoIcon, testID: 'todo-more-time' },
  repeat: { labelKey: 'chip.repeat', Icon: RepeatDuoIcon, testID: 'todo-more-repeat' },
  priority: { labelKey: 'priority.title', Icon: FlagDuoIcon, testID: 'todo-more-priority' },
  subTodos: { labelKey: 'add.subTodos', Icon: ChecklistDuoIcon, testID: 'todo-more-sub-todos' },
} as const satisfies Record<TodoMoreRow, unknown>;

interface TodoMoreOptionsProps {
  options: readonly TodoMoreOption[];
  value: TodoMoreValue;
  onChange: (value: TodoMoreValue) => void;
  /** 하위 할 일을 함께 쓰는 창이다. 없으면 그 줄을 보이지 않는다 */
  onSubTodosPress?: () => void;
}

/** 칩 줄에서 뺀 덜 쓰는 값. 고른 줄의 고르기 화면을 같은 시트에서 이어 보여 시트를 닫고 다시 열지 않는다 */
export function TodoMoreOptions({
  options,
  value,
  onChange,
  onSubTodosPress,
}: TodoMoreOptionsProps) {
  const [picked, setPicked] = useState<TodoMoreOption | null>(null);
  const showOptions = () => setPicked(null);

  return match(picked)
    .with(null, () => (
      <TodoMoreOptions.Menu
        rows={getTodoMoreRows(options, { hasSubTodos: onSubTodosPress != null })}
        onRowPress={(row) => (row === 'subTodos' ? onSubTodosPress?.() : setPicked(row))}
      />
    ))
    .with('time', () => (
      <QueryErrorBoundary fallback={TodoTimePicker.Error}>
        <Suspense fallback={<TodoTimePicker.Loading />}>
          <TodoTimePicker
            startDate={value.startDate}
            isRecurring={value.repeat != null}
            value={value}
            onChange={(time) => onChange({ ...value, ...time })}
            onCancel={showOptions}
          />
        </Suspense>
      </QueryErrorBoundary>
    ))
    .with('repeat', () => (
      <TodoRepeatPicker
        value={value}
        onChange={(repeat) =>
          onChange({ ...value, ...TodoSchedulePolicy.withRepeat(value, repeat) })
        }
        onCancel={showOptions}
      />
    ))
    .with('priority', () => (
      <TodoPriorityPicker
        value={value.priority}
        onChange={(priority) => onChange({ ...value, priority })}
        onCancel={showOptions}
      />
    ))
    .exhaustive();
}

/** 이 창의 "더 보기"에 있는 줄. 버튼의 화면 읽기 안내도 같은 줄을 읽는다 */
export function getTodoMoreRows(
  options: readonly TodoMoreOption[],
  { hasSubTodos }: { hasSubTodos: boolean },
): readonly TodoMoreRow[] {
  return hasSubTodos ? [...options, 'subTodos'] : options;
}

interface TodoMoreOptionsMenuProps {
  rows: readonly TodoMoreRow[];
  onRowPress: (row: TodoMoreRow) => void;
}

function TodoMoreOptionsMenu({ rows, onRowPress }: TodoMoreOptionsMenuProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();

  return (
    <SheetHeaderLayout
      gap={8}
      header={
        <Text size="b1" weight="bold" align="center" accessibilityRole="header">
          {t('chip.more')}
        </Text>
      }
    >
      <SettingsListGroup>
        {rows.map((row) => {
          const { labelKey, Icon, testID } = TODO_MORE_OPTION_ROWS[row];

          return (
            <SettingsListGroup.Item
              key={row}
              icon={
                <Icon
                  width={fontScaledSize(24)}
                  height={fontScaledSize(24)}
                  colorClassName="text-foreground"
                />
              }
              label={t(labelKey)}
              // 하위 할 일은 다음 고르기 없이 작성 창으로 돌아가 화살표가 없다
              right={row === 'subTodos' ? false : undefined}
              onPress={() => onRowPress(row)}
              testID={testID}
            />
          );
        })}
      </SettingsListGroup>
    </SheetHeaderLayout>
  );
}
TodoMoreOptions.Menu = TodoMoreOptionsMenu;
