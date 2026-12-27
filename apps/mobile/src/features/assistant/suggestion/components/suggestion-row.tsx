import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import type { TimeFormat } from '@src/shared/date/format/date-format';
import { formatDayCountLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTranslation } from '@src/shared/i18n';
import { Box, Button, HStack, Spacing, Text, VStack } from '@src/shared/ui';
import { Separator } from 'heroui-native';

import { type AiSuggestion, AiSuggestionPolicy } from '../domains/ai-suggestion.model';
import { formatSuggestionTime } from '../utils/suggestion-schedule.view-model';

interface SuggestionRowProps {
  suggestion: AiSuggestion;
  timeFormat: TimeFormat;
  onMake: () => void;
  /** 없으면 거절 버튼을 그리지 않는다 */
  onDismiss?: () => void;
  isDismissing?: boolean;
  isLast?: boolean;
}

/** 제안 한 줄. 받은 표기로 그리고 거절·만들기는 부르는 곳이 한다 */
export function SuggestionRow({
  suggestion,
  timeFormat,
  onMake,
  onDismiss,
  isDismissing = false,
  isLast = false,
}: SuggestionRowProps) {
  const { t } = useTranslation('ai');
  const dateFormatContext = useDateFormatContext();

  return (
    <Box className="py-3">
      <VStack gap={2}>
        <TodoRow.TitleLine
          label={
            <TodoRow.Label isCompleted={false} numberOfLines={2} className="flex-1">
              {suggestion.title}
            </TodoRow.Label>
          }
          isPrivate={false}
        />
        <TodoRow.ScheduleLine
          repeat={AiSuggestionPolicy.getTodoRepeat(suggestion)}
          isRepeating
          timeLabel={formatSuggestionTime(suggestion, timeFormat, dateFormatContext)}
        />
        {suggestion.evidence != null && (
          <Text size="e1" color="muted">
            {t('suggestions.item.evidence', {
              period: formatDayCountLabel(suggestion.evidence.periodDays, dateFormatContext),
              total: suggestion.evidence.recordedCount,
              done: suggestion.evidence.completedCount,
            })}
          </Text>
        )}
      </VStack>

      <Spacing size={12} />

      <HStack gap={8} justify="end">
        {onDismiss != null && (
          <Button size="sm" variant="tertiary" isLoading={isDismissing} onPress={onDismiss}>
            {t('suggestions.item.dismiss')}
          </Button>
        )}
        <Button size="sm" isDisabled={isDismissing} onPress={onMake}>
          {t('suggestions.item.make')}
        </Button>
      </HStack>

      {!isLast && (
        <>
          <Spacing size={12} />
          <Separator />
        </>
      )}
    </Box>
  );
}
