import { useTranslation } from '@src/shared/i18n';
import { Chip } from 'heroui-native';
import type { ComponentProps } from 'react';

import type { TodoImportAccountProvider } from '../domains/todo-import-collection.model';
import { getCalendarSourceLabelKey } from '../utils/todo-import.view-model';

interface CalendarSourceBadgeProps extends Omit<ComponentProps<typeof Chip>, 'children' | 'color'> {
  provider: TodoImportAccountProvider;
}

/** Apple·Google·Microsoft는 서면 허락 없이 로고·브랜드 색을 쓰지 못하게 해 서비스 이름 글자로만 보인다 */
export function CalendarSourceBadge({ provider, ...props }: CalendarSourceBadgeProps) {
  const { t } = useTranslation('todoImport');

  return (
    <Chip size="sm" variant="soft" color="default" pointerEvents="none" {...props}>
      <Chip.Label numberOfLines={1}>{t(getCalendarSourceLabelKey(provider))}</Chip.Label>
    </Chip>
  );
}
