import { TODO_PRIORITIES, type TodoPriority } from '@aido/api/vocabulary';
import { PickerChoice } from '@src/features/planning/category/components/picker-choice';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { FlagFilledIcon, FlagIcon, SheetHeaderLayout, VStack } from '@src/shared/ui';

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

  return (
    <SheetHeaderLayout
      gap={8}
      header={<PickerTitleBar title={t('priority.title')} onCancel={onCancel} />}
    >
      <VStack accessibilityRole="radiogroup">
        {TODO_PRIORITIES.map((priority) => (
          <PickerChoice
            key={priority}
            icon={<PriorityFlag priority={priority} />}
            label={t(`priority.${priority}`)}
            // 깃발이 저마다 색을 가져 주황 바탕을 겹치지 않는다
            tone="neutral"
            isSelected={priority === value}
            onPress={() => onChange(priority)}
          />
        ))}
      </VStack>
    </SheetHeaderLayout>
  );
}

/** 우선순위 없음은 빈 깃발이라 면도 비운다 */
function PriorityFlag({ priority }: { priority: TodoPriority }) {
  const fontScaledSize = useFontScaledSize();
  const size = { width: fontScaledSize(20), height: fontScaledSize(20) };
  const { foreground } = TODO_PRIORITY_STYLE[priority];

  if (priority === 'NONE') {
    return <FlagIcon {...size} colorClassName={foreground} faceColorClassName="text-transparent" />;
  }
  return <FlagFilledIcon {...size} colorClassName={foreground} />;
}
