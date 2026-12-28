import { AI_SUGGESTION_LIMITS } from '@aido/api/vocabulary';
import {
  useGetPreferenceQueryOptions,
  useGetTimeFormatQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { formatDayCountLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { type QueryErrorFallbackProps, Text, VStack } from '@src/shared/ui';
import { useMutation, usePrefetchQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useRouter, useIsFocused } from 'expo-router';
import { Surface } from 'heroui-native';

import type { AiSuggestion } from '../domains/ai-suggestion.model';
import { isSuggestionsPremiumRequiredError } from '../domains/suggestion.error';
import { usePromptSuggestionLimit } from '../hooks/use-prompt-suggestion-limit';
import { useActOnSuggestionMutationOptions } from '../queries/suggestion.mutations';
import { useGetSuggestionsQueryOptions } from '../queries/suggestion.queries';
import { SampleSuggestionList } from './sample-suggestion-list';
import { SuggestionRow } from './suggestion-row';
import { SuggestionStatus } from './suggestion-status';

export function SuggestionsList() {
  const { t } = useTranslation('ai');
  const dateFormatContext = useDateFormatContext();
  // 줄이 읽는 시간 표기를 목록을 받은 뒤에야 조회하지 않게 함께 건다
  usePrefetchQuery(useGetPreferenceQueryOptions());
  const isFocused = useIsFocused();
  const { data: list } = useSuspenseQuery({
    ...useGetSuggestionsQueryOptions(),
    subscribed: isFocused,
  });
  const router = useRouter();
  const push = useNavigationTap(router.push);

  if (list.suggestions.length === 0) {
    return null;
  }

  const handleMake = (suggestionId: number) =>
    push({ pathname: '/suggestions/[suggestionId]/category', params: { suggestionId } });

  return (
    <VStack gap={12}>
      <Surface className="py-1">
        {list.suggestions.map((suggestion, index) => (
          <PendingSuggestion
            key={suggestion.id}
            suggestion={suggestion}
            onMake={() => handleMake(suggestion.id)}
            isLast={index === list.suggestions.length - 1}
          />
        ))}
      </Surface>
      <Text size="e1" color="muted" align="center">
        {t('suggestions.expiryNotice', {
          period: formatDayCountLabel(
            AI_SUGGESTION_LIMITS.SUGGESTION_EXPIRY_DAYS,
            dateFormatContext,
          ),
        })}
      </Text>
    </VStack>
  );
}

function SuggestionsListError(props: QueryErrorFallbackProps) {
  // 한도 스냅샷이 늦어 프리미엄으로 물었지만 서버가 거절했다. 구독 상태를 다시 받는 동안 무료 화면과 같은 구성을 보인다
  if (isSuggestionsPremiumRequiredError(props.error)) {
    return <SampleSuggestionList />;
  }

  return <SuggestionStatus.Error {...props} />;
}
SuggestionsList.Error = SuggestionsListError;

interface PendingSuggestionProps {
  suggestion: AiSuggestion;
  onMake: () => void;
  isLast: boolean;
}

/** 서버에 있는 제안 한 줄. 거절과 그 연타 가드를 줄마다 가져 다른 줄의 거절을 막거나 덮지 않는다 */
function PendingSuggestion({ suggestion, onMake, isLast }: PendingSuggestionProps) {
  const { data: timeFormat } = useSuspenseQuery(useGetTimeFormatQueryOptions());
  const promptSuggestionLimit = usePromptSuggestionLimit();
  // 한도 안내는 mutation 단계에 건다. 호출 단계 콜백은 줄이 내려가면 불리지 않는다
  const dismissSuggestion = useMutation({
    ...useActOnSuggestionMutationOptions(),
    onError: promptSuggestionLimit,
  });
  // isPending은 다시 그린 뒤에야 켜져 같은 프레임의 두 번째 누름이 거절을 한 번 더 보낸다
  const handleDismiss = useSingleTap(() =>
    dismissSuggestion.mutate({
      suggestionId: suggestion.id,
      input: { action: 'dismiss' },
      source: 'suggestions_screen',
    }),
  );

  return (
    <SuggestionRow
      suggestion={suggestion}
      timeFormat={timeFormat}
      onMake={onMake}
      onDismiss={handleDismiss}
      isDismissing={dismissSuggestion.isPending}
      isLast={isLast}
    />
  );
}
