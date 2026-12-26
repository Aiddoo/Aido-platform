import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  HStack,
  Spacing,
  Text,
  TextButton,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { usePrefetchQuery, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter, useIsFocused } from 'expo-router';
import { Separator, Skeleton, Surface } from 'heroui-native';

import { PREVIEW_SUGGESTION_COUNT } from '../constants/suggestion.constants';
import { type AiSuggestion, AiSuggestionPolicy } from '../domains/ai-suggestion.model';
import { SuggestionListSelect, useGetSuggestionsQueryOptions } from '../queries/suggestion.queries';
import { formatSuggestionTime } from '../utils/suggestion-schedule.view-model';

interface SuggestionsPreviewProps {
  /** 리포트와의 간격은 상세 화면이 정한다 */
  className?: string;
}

export function SuggestionsPreview({ className }: SuggestionsPreviewProps) {
  const { t } = useTranslation('ai');
  const router = useRouter();
  const push = useNavigationTap(router.push);
  // 줄이 읽는 시간 표기를 제안을 받은 뒤에야 조회하지 않게 함께 건다
  usePrefetchQuery(useGetPreferenceQueryOptions());
  // 분석 중 polling이 다른 탭에서 돌지 않게 가려지면 구독을 끊는다
  const isFocused = useIsFocused();
  const { data: suggestions } = useSuspenseQuery({
    ...useGetSuggestionsQueryOptions(),
    select: SuggestionListSelect.preview,
    subscribed: isFocused,
  });

  if (suggestions.length === 0) {
    return null;
  }

  return (
    <VStack gap={8} className={className}>
      <HStack justify="between" align="center">
        <Text size="b3" weight="semibold">
          {t('suggestions.preview.title')}
        </Text>
        <TextButton size="sm" variant="arrow" onPress={() => push('/suggestions')}>
          {t('suggestions.preview.viewAll')}
        </TextButton>
      </HStack>
      <Surface className="py-2">
        {suggestions.map((suggestion, index) => (
          <SuggestionsPreview.Item
            key={suggestion.id}
            suggestion={suggestion}
            isLast={index === suggestions.length - 1}
          />
        ))}
      </Surface>
    </VStack>
  );
}

interface SuggestionsPreviewItemProps {
  suggestion: AiSuggestion;
  isLast: boolean;
}

function SuggestionsPreviewItem({ suggestion, isLast }: SuggestionsPreviewItemProps) {
  const { t } = useTranslation('ai');
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormatContext = useDateFormatContext();
  const router = useRouter();
  const push = useNavigationTap(router.push);

  const handleMakePress = () =>
    push({
      pathname: '/suggestions/[suggestionId]/category',
      params: { suggestionId: suggestion.id, source: 'report_preview' },
    });

  return (
    <Box className="py-2">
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
          timeLabel={formatSuggestionTime(suggestion, preference.timeFormat, dateFormatContext)}
        />
      </VStack>

      <Spacing size={12} />

      <HStack justify="end">
        <Button size="sm" onPress={handleMakePress}>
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
SuggestionsPreview.Item = SuggestionsPreviewItem;

function SuggestionsPreviewLoading({ className }: SuggestionsPreviewProps) {
  return (
    <VStack gap={8} className={className}>
      <HStack justify="between" align="center">
        <TextSkeleton size="b3" className="w-32" />
        <TextSkeleton size="e1" className="w-16" />
      </HStack>
      <Surface className="py-2">
        {range(PREVIEW_SUGGESTION_COUNT).map((index) => (
          <Box key={index} className="py-2">
            <VStack gap={2}>
              <TextSkeleton size="b3" className="w-32" />
              <TextSkeleton size="e1" className="w-40" />
            </VStack>
            <Spacing size={12} />
            <HStack justify="end">
              <Skeleton className="h-9 w-24 rounded-full" />
            </HStack>
            {index < PREVIEW_SUGGESTION_COUNT - 1 && (
              <>
                <Spacing size={12} />
                <Separator />
              </>
            )}
          </Box>
        ))}
      </Surface>
    </VStack>
  );
}
SuggestionsPreview.Loading = SuggestionsPreviewLoading;
