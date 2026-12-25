import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  DashedDivider,
  H3,
  HStack,
  Mascot,
  ScallopedContainer,
  Text,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useSuspenseQuery } from '@tanstack/react-query';
import { type Href, useRouter } from 'expo-router';
import { match } from 'ts-pattern';

import { TodoImportPolicy } from '../domains/todo-import.model';
import { useTodoImportId } from '../hooks/use-todo-import-params';
import { useGetTodoImportQueryOptions } from '../queries/todo-import.queries';
import { formatUnbreakableLabel } from '../utils/todo-import.view-model';
import { TodoImportUndoButton } from './todo-import-undo-button';

export function TodoImportResult() {
  const { t } = useTranslation(['todoImport', 'common']);
  const [importId] = useTodoImportId();
  const now = useMinuteNow();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const { data: todoImport } = useSuspenseQuery(useGetTodoImportQueryOptions({ importId }));

  const router = useRouter();
  const leaveToFeed = useSingleTap((href: Href) => {
    // 가져오기 화면은 연 탭(대개 마이)에 쌓여 있어, 먼저 그 탭을 첫 화면으로 되돌려야 탭을 다시 눌렀을 때 결과가 남지 않는다
    if (router.canDismiss()) {
      router.dismissAll();
    }
    router.navigate(href);
  });

  const { counts, status, firstDate } = todoImport;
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
    <VStack gap={20}>
      <VStack align="center" gap={12}>
        <Mascot pose="seated" className="h-28" />
        <H3 align="center" textBreakStrategy="highQuality">
          {title}
        </H3>
      </VStack>

      <ScallopedContainer>
        <VStack gap={4} className="px-5 pt-5">
          <Count label={t('result.counts.created')} count={counts.created} isShownWhenZero />
          <Count label={t('result.counts.skippedDuplicate')} count={counts.skippedDuplicate} />
          <Count label={t('result.counts.skippedCapacity')} count={counts.skippedCapacity} />
          <Count
            label={t('result.counts.skippedCategoryMissing')}
            count={counts.skippedCategoryMissing}
          />
          <Count label={t('result.counts.skippedInvalid')} count={counts.skippedInvalid} />
        </VStack>
        {status === 'UNDONE' && (
          <>
            <DashedDivider className="mx-5 my-4" />
            <VStack gap={4} className="px-5">
              <Count label={t('result.counts.undone')} count={counts.undone} />
              <Count label={t('result.counts.keptCompleted')} count={counts.keptCompleted} />
            </VStack>
          </>
        )}
        <DashedDivider className="mx-5 my-4" />
        <WordWrapText size="b4" color="muted" className="px-5 pb-5">
          {lastUndoDate == null
            ? t('result.duplicateNotice')
            : t('result.undoNotice', {
                date: formatUnbreakableLabel(
                  formatYearAwareDateKeyLabel(lastUndoDate, todayKey, dateFormatContext),
                ),
              })}
        </WordWrapText>
      </ScallopedContainer>

      <VStack gap={8}>
        <Button
          onPress={() =>
            leaveToFeed(
              firstDate == null ? '/feed' : { pathname: '/feed', params: { date: firstDate } },
            )
          }
        >
          {t('result.viewTodos')}
        </Button>
        <TodoImportUndoButton variant="secondary">{t('result.undo')}</TodoImportUndoButton>
      </VStack>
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
