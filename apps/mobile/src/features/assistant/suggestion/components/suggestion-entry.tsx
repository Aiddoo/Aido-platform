import { useInlinePremiumGate } from '@src/features/billing/subscription/hooks/use-inline-premium-gate';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import { QueryErrorFallback, type QueryErrorFallbackProps, RepeatIcon, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useRouter, useIsFocused } from 'expo-router';
import { Chip, PressableFeedback } from 'heroui-native';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

import { isSuggestionsPremiumRequiredError } from '../domains/suggestion.error';
import {
  selectCanUseSuggestions,
  SuggestionListSelect,
  useGetSuggestionsQueryOptions,
} from '../queries/suggestion.queries';

const ICON_SIZE = 18;

/** 목록 맨 아래에 늘 있는 AI 제안 한 줄. 카드가 아니라 줄이고, 찾은 제안이 있을 때만 글자가 짙다 */
export function SuggestionEntry() {
  const { t } = useTranslation('todo');
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const { data: canUseSuggestions } = useSuspenseQuery({
    ...useGetEntitlementsQueryOptions(),
    select: selectCanUseSuggestions,
  });

  if (!canUseSuggestions) {
    return (
      <EntryRow
        label={t('feed.suggestionFree')}
        isPremiumOnly
        onPress={() => push('/suggestions')}
      />
    );
  }

  // 제안만 늦게 오면 "불러오는 중" 대신 제안을 기다린다는 문구를 보인다
  return (
    <Suspense fallback={<EntryRow label={t('feed.suggestionsLoading')} />}>
      <SuggestionEntry.Contents />
    </Suspense>
  );
}

function SuggestionEntryContents() {
  const { t } = useTranslation(['todo', 'ai']);
  const router = useRouter();
  const push = useNavigationTap(router.push);
  // 분석 중 polling이 다른 탭·화면에 가려진 동안 돌지 않게 구독을 끊는다
  const isFocused = useIsFocused();
  const { data: entry } = useSuspenseQuery({
    ...useGetSuggestionsQueryOptions(),
    select: SuggestionListSelect.entry,
    subscribed: isFocused,
  });

  const label = match(entry.state)
    .with('HAS_SUGGESTIONS', () =>
      t('ai:suggestions.status.hasSuggestions', { count: entry.count }),
    )
    .with('ANALYZING', () => t('ai:suggestions.status.analyzing'))
    .with('DONE_FOR_TODAY', () => t('ai:suggestions.status.doneForToday'))
    .with('NO_PATTERN_FOUND', () => t('ai:suggestions.status.noPatternFound'))
    .with('UNAVAILABLE_TODAY', () => t('ai:suggestions.status.unavailableToday'))
    .with('NEEDS_MORE_TODOS', () => t('todo:feed.suggestion.needsMoreTodos'))
    .with('NEEDS_AI_CONSENT', () => t('todo:feed.suggestion.needsAiConsent'))
    .with('WAITING_FOR_NEXT_RUN', () => t('ai:suggestions.status.waitingForNextRun'))
    .exhaustive();

  return (
    <EntryRow label={label} hasSuggestions={0 < entry.count} onPress={() => push('/suggestions')} />
  );
}
SuggestionEntry.Contents = SuggestionEntryContents;

function SuggestionEntryLoading() {
  const { t } = useTranslation('todo');
  return <EntryRow label={t('feed.loading')} />;
}
SuggestionEntry.Loading = SuggestionEntryLoading;

function SuggestionEntryError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['todo', 'ai']);

  // 한도 스냅샷이 늦어 프리미엄으로 보였지만 서버는 거절했다. 다시 시도 대신 결제 화면으로 보낸다
  if (isSuggestionsPremiumRequiredError(error)) {
    return <PremiumRequiredEntry />;
  }

  return (
    // 다른 제안 문구처럼 왼쪽에서 시작해 오른쪽 아래에 떠 있는 고양이 버튼과 닿지 않는다
    <QueryErrorFallback.Inline
      message={t('todo:feed.suggestionsLoadFailed')}
      reset={reset}
      className="min-h-12 justify-start px-4 py-2"
    />
  );
}
SuggestionEntry.Error = SuggestionEntryError;

function PremiumRequiredEntry() {
  const { t } = useTranslation('ai');
  const handleSubscribePress = useInlinePremiumGate('AI_SUGGESTION', { surface: 'suggestions' });

  return <EntryRow label={t('suggestions.toasts.premiumOnly')} onPress={handleSubscribePress} />;
}

interface EntryRowProps {
  label: string;
  /** 볼 제안이 있다. 있을 때만 글자가 짙다 */
  hasSuggestions?: boolean;
  /** 무료 사용자가 눌러 보기 전에 프리미엄 기능임을 알린다 */
  isPremiumOnly?: boolean;
  onPress?: () => void;
}

function EntryRow({
  label,
  hasSuggestions = false,
  isPremiumOnly = false,
  onPress,
}: EntryRowProps) {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();

  return (
    <PressableFeedback
      className="min-h-12 flex-row items-center gap-3 px-4 py-2"
      accessibilityRole="button"
      isDisabled={onPress == null}
      onPress={onPress}
    >
      <RepeatIcon
        width={fontScaledSize(ICON_SIZE)}
        height={fontScaledSize(ICON_SIZE)}
        colorClassName={cn(hasSuggestions ? 'text-foreground' : 'text-muted')}
        faceColorClassName={cn(hasSuggestions ? 'text-accent-face' : 'text-accent-face-muted')}
      />
      <Text
        size="b3"
        weight="semibold"
        color={hasSuggestions ? 'default' : 'muted'}
        className="flex-1"
        textBreakStrategy="highQuality"
      >
        {label}
      </Text>
      {isPremiumOnly && (
        // Chip도 Pressable이라 그대로 두면 칩 자리 탭을 가로채 줄이 눌리지 않는다
        <Chip size="sm" variant="soft" pointerEvents="none">
          <Chip.Label numberOfLines={1}>{t('tier.premium')}</Chip.Label>
        </Chip>
      )}
    </PressableFeedback>
  );
}
