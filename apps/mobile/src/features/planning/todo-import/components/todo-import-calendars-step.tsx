import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  QueryErrorBoundary,
  QueryErrorFallback,
  SettingsListGroup,
  Spacing,
} from '@src/shared/ui';
import { Suspense } from 'react';

import type { TodoImportRange } from '../domains/todo-import-range.model';
import { CalendarSourceList } from './calendar-source-list';
import { ImportEndDateChips } from './import-end-date-chips';
import { ImportRangeInput } from './import-range-input';
import { LastTodoImportRow } from './last-todo-import-row';
import { MissingCalendarHelp } from './missing-calendar-help';

interface TodoImportCalendarsStepProps {
  range: TodoImportRange;
  onRangeChange: (range: TodoImportRange) => void;
  /** 고른 캘린더 키. null은 기본 선택이다 */
  collectionKeys: readonly string[] | null;
  onCollectionKeysChange: (collectionKeys: string[]) => void;
}

/** 가져올 기간과 캘린더를 고른다 */
export function TodoImportCalendarsStep({
  range,
  onRangeChange,
  collectionKeys,
  onCollectionKeysChange,
}: TodoImportCalendarsStepProps) {
  const { t } = useTranslation('todoImport');

  return (
    <>
      {/* 지난 가져오기가 없으면 줄도 간격도 없다 */}
      <LastTodoImportRow className="mb-3" />

      <ImportRangeInput value={range} onChange={onRangeChange}>
        <SettingsListGroup.Custom>
          {/* 기간 안내를 읽지 못해도 서버가 시작할 때 기간을 다시 확인해 칩만 숨긴다 */}
          <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
            <Suspense fallback={<ImportEndDateChips.Loading />}>
              <ImportEndDateChips
                value={range}
                onChange={onRangeChange}
                accessibilityLabel={t('range.title')}
              />
            </Suspense>
          </QueryErrorBoundary>
        </SettingsListGroup.Custom>
      </ImportRangeInput>

      <Spacing size={12} />

      <QueryErrorBoundary
        fallback={CalendarSourceList.Error}
        resetKeys={[range.startDate, range.endDate]}
      >
        <Suspense fallback={<CalendarSourceList.Loading />}>
          <CalendarSourceList
            startDate={range.startDate}
            endDate={range.endDate}
            value={collectionKeys}
            onChange={onCollectionKeysChange}
          />
        </Suspense>
      </QueryErrorBoundary>

      <Spacing size={16} />

      <Box className="self-center">
        <MissingCalendarHelp />
      </Box>
    </>
  );
}
