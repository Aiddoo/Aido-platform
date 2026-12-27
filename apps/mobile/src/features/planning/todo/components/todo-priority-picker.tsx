import { TODO_PRIORITIES, type TodoPriority } from '@aido/api/vocabulary';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  CheckIcon,
  FlagFilledIcon,
  FlagIcon,
  SettingsListGroup,
  SheetHeaderLayout,
} from '@src/shared/ui';

import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { PickerTitleBar } from './picker-title-bar';

interface TodoPriorityPickerProps {
  value: TodoPriority;
  onChange: (priority: TodoPriority) => void;
  onCancel: () => void;
}

/** 넷 중 하나를 누르면 바로 정해진다 */
export function TodoPriorityPicker({ value, onChange, onCancel }: TodoPriorityPickerProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();

  return (
    <SheetHeaderLayout
      gap={8}
      header={<PickerTitleBar title={t('priority.title')} onCancel={onCancel} />}
    >
      <SettingsListGroup accessibilityRole="radiogroup">
        {TODO_PRIORITIES.map((priority) => {
          const Icon = priority === 'NONE' ? FlagIcon : FlagFilledIcon;
          const isSelected = priority === value;

          return (
            <SettingsListGroup.Item
              key={priority}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected }}
              icon={
                <Icon
                  width={fontScaledSize(20)}
                  height={fontScaledSize(20)}
                  colorClassName={TODO_PRIORITY_STYLE[priority].foreground}
                />
              }
              label={t(`priority.${priority}`)}
              isSelected={isSelected}
              right={
                isSelected && (
                  <CheckIcon
                    width={fontScaledSize(20)}
                    height={fontScaledSize(20)}
                    colorClassName="text-accent"
                  />
                )
              }
              onPress={() => onChange(priority)}
            />
          );
        })}
      </SettingsListGroup>
    </SheetHeaderLayout>
  );
}
