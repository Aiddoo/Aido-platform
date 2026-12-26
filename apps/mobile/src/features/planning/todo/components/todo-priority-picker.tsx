import { TODO_PRIORITIES, type TodoPriority } from '@aido/api/vocabulary';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { FlagFilledIcon, FlagIcon, SheetHeaderLayout, VStack } from '@src/shared/ui';

import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { PickerChoice } from './picker-choice';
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
      <VStack accessibilityRole="radiogroup">
        {TODO_PRIORITIES.map((priority) => {
          const Icon = priority === 'NONE' ? FlagIcon : FlagFilledIcon;

          return (
            <PickerChoice
              key={priority}
              icon={
                <Icon
                  width={fontScaledSize(20)}
                  height={fontScaledSize(20)}
                  colorClassName={TODO_PRIORITY_STYLE[priority].foreground}
                />
              }
              label={t(`priority.${priority}`)}
              // 깃발이 저마다 색을 가져 주황 바탕을 겹치지 않는다
              tone="neutral"
              isSelected={priority === value}
              onPress={() => onChange(priority)}
            />
          );
        })}
      </VStack>
    </SheetHeaderLayout>
  );
}
