import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { H3, HStack, Mascot, Text, VStack, WordWrapText } from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Separator, Surface } from 'heroui-native';
import { match } from 'ts-pattern';

import { TodoImportPolicy } from '../domains/todo-import.model';
import { useTodoImportId } from '../hooks/use-todo-import-params';
import { useGetTodoImportQueryOptions } from '../queries/todo-import.queries';
import { formatUnbreakableLabel } from '../utils/todo-import.view-model';

export function TodoImportResult() {
  const { t } = useTranslation('todoImport');
  const [importId] = useTodoImportId();
  const now = useMinuteNow();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const { data: todoImport } = useSuspenseQuery(useGetTodoImportQueryOptions({ importId }));

  const { counts, status } = todoImport;
  const lastUndoDate = TodoImportPolicy.canUndo(todoImport, now)
    ? TodoImportPolicy.findLastUndoDate(todoImport, dateFormatContext.timezone)
    : null;
  const title = match(status)
    .with('UNDOING', () => t('result.undoingTitle'))
    .with('UNDONE', () => t('result.undoneTitle', { count: counts.undone }))
    .otherwise(() =>
      counts.created === 0
        ? t('result.alreadyImportedTitle')
        : t('result.completedTitle', { count: counts.created }),
    );

  return (
    <VStack gap={16}>
      <Mascot pose="seated" className="h-28 self-center" />
      <Surface className="gap-4 p-5">
        <VStack gap={4}>
          <H3 align="center" textBreakStrategy="highQuality" accessibilityLiveRegion="polite">
            {title}
          </H3>
          <WordWrapText size="b3" color="muted" align="center">
            {lastUndoDate == null
              ? t('result.duplicateNotice')
              : t('result.undoNotice', {
                  date: formatUnbreakableLabel(
                    formatYearAwareDateKeyLabel(lastUndoDate, todayKey, dateFormatContext),
                  ),
                })}
          </WordWrapText>
        </VStack>
        <Separator />
        <VStack gap={4}>
          <Count label={t('result.counts.created')} count={counts.created} isShownWhenZero />
          <Count label={t('result.counts.skippedDuplicate')} count={counts.skippedDuplicate} />
          <Count label={t('result.counts.skippedCapacity')} count={counts.skippedCapacity} />
          <Count
            label={t('result.counts.skippedCategoryMissing')}
            count={counts.skippedCategoryMissing}
          />
          <Count label={t('result.counts.skippedInvalid')} count={counts.skippedInvalid} />
          {status === 'UNDONE' && (
            <>
              <Count label={t('result.counts.undone')} count={counts.undone} />
              <Count label={t('result.counts.keptCompleted')} count={counts.keptCompleted} />
            </>
          )}
        </VStack>
      </Surface>
    </VStack>
  );
}

interface CountProps {
  label: string;
  count: number;
  /** 만든 수는 0이어도 보인다. 건너뛴 이유는 있을 때만 보인다 */
  isShownWhenZero?: boolean;
}

function Count({ label, count, isShownWhenZero = false }: CountProps) {
  const { locale } = useDateFormatContext();

  if (count === 0 && !isShownWhenZero) {
    return null;
  }

  return (
    <HStack align="center" justify="between" gap={12} className="py-1">
      <WordWrapText size="b3" className="flex-1">
        {label}
      </WordWrapText>
      <Text size="b3" weight="semibold" className="tabular-nums">
        {formatCount(count, locale)}
      </Text>
    </HStack>
  );
}
