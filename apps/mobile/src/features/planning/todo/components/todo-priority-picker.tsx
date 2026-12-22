import { TODO_PRIORITIES, type TodoPriority } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import {
  ChoiceRadio,
  FlagFilledIcon,
  FlagIcon,
  HStack,
  SheetHeaderLayout,
  Text,
} from '@src/shared/ui';
import { RadioGroup } from 'heroui-native';
import { useState } from 'react';

import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { PickerTitleBar } from './picker-title-bar';

interface TodoPriorityPickerProps {
  value: TodoPriority;
  onChange: (priority: TodoPriority) => void;
  onCancel: () => void;
}

export function TodoPriorityPicker({ value, onChange, onCancel }: TodoPriorityPickerProps) {
  const { t } = useTranslation('todo');
  const [selected, setSelected] = useState(value);
  return (
    <SheetHeaderLayout
      gap={16}
      header={
        <PickerTitleBar
          title={t('priority.title')}
          onCancel={onCancel}
          onConfirm={() => onChange(selected)}
        />
      }
    >
      <RadioGroup
        value={selected}
        onValueChange={(next) => {
          const choice = TODO_PRIORITIES.find((priority) => priority === next);
          if (choice != null) {
            setSelected(choice);
          }
        }}
      >
        {TODO_PRIORITIES.map((priority) => {
          const style = TODO_PRIORITY_STYLE[priority];
          const Icon = priority === 'NONE' ? FlagIcon : FlagFilledIcon;
          return (
            <RadioGroup.Item
              key={priority}
              value={priority}
              accessibilityLabel={t(`priority.${priority}`)}
              className="rounded-xl"
            >
              <HStack align="center" gap={12} className="min-h-12 flex-1 px-3 py-3">
                <Icon width={18} height={18} colorClassName={style.foreground} />
                <Text size="b2" weight="medium" className="flex-1">
                  {t(`priority.${priority}`)}
                </Text>
                <ChoiceRadio />
              </HStack>
            </RadioGroup.Item>
          );
        })}
      </RadioGroup>
    </SheetHeaderLayout>
  );
}
