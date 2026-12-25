import { useTranslation } from '@src/shared/i18n';
import { QueryErrorBoundary, SettingsListGroup, Spacing, WordWrapText } from '@src/shared/ui';
import { type ComponentProps, Suspense } from 'react';

import type { TodoImportSelection } from '../domains/todo-import-selection.model';
import { ImportReviewSummary } from './import-review-summary';

interface TodoImportOptionsStepProps
  extends
    Pick<
      ComponentProps<typeof ImportReviewSummary>,
      'plan' | 'range' | 'onRangePress' | 'onCalendarsPress' | 'onDestinationPress'
    >,
    Pick<TodoImportSelection, 'timeMode' | 'visibility'> {
  onTimeModeChange: (timeMode: TodoImportSelection['timeMode']) => void;
  onVisibilityChange: (visibility: TodoImportSelection['visibility']) => void;
}

/** 고른 것을 마지막으로 확인하고 시간과 공개를 정한다 */
export function TodoImportOptionsStep({
  timeMode,
  onTimeModeChange,
  visibility,
  onVisibilityChange,
  ...review
}: TodoImportOptionsStepProps) {
  const { t } = useTranslation('todoImport');

  return (
    <>
      <QueryErrorBoundary fallback={ImportReviewSummary.Error}>
        <Suspense fallback={<ImportReviewSummary.Loading />}>
          <ImportReviewSummary {...review} />
        </Suspense>
      </QueryErrorBoundary>

      <Spacing size={12} />

      <SettingsListGroup>
        <SettingsListGroup.Toggle
          label={t('options.includeTime')}
          isSelected={timeMode === 'TIME'}
          onSelectedChange={(isSelected) => onTimeModeChange(isSelected ? 'TIME' : 'DATE_ONLY')}
        />
        <SettingsListGroup.Separator />
        <SettingsListGroup.Toggle
          label={t('options.shareWithFriends')}
          isSelected={visibility === 'PUBLIC'}
          onSelectedChange={(isSelected) => onVisibilityChange(isSelected ? 'PUBLIC' : 'PRIVATE')}
        />
      </SettingsListGroup>

      <Spacing size={12} />

      <WordWrapText size="b4" color="muted">
        {t('options.disclosure')}
      </WordWrapText>
    </>
  );
}
