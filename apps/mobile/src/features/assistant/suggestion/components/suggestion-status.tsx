import { AI_SUGGESTION_LIMITS } from '@aido/api/vocabulary';
import { ConsentPolicy } from '@src/features/identity/consent/domains/consent.model';
import { useAiDataSharingConsentGate } from '@src/features/identity/consent/hooks/use-ai-data-sharing-consent-gate';
import { useGetConsentQueryOptions } from '@src/features/identity/consent/queries/consent.queries';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTrack, useTrackView } from '@src/shared/analytics';
import { formatDayCountLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import {
  AiIcon,
  Box,
  Button,
  H4,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Spacing,
  Text,
  TextSkeleton,
  VStack,
  TodoIllustration,
} from '@src/shared/ui';
import { useIsFetching, useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { Spinner } from 'heroui-native';
import type { ReactNode } from 'react';
import { match } from 'ts-pattern';

import { AiSuggestionListPolicy } from '../domains/ai-suggestion-list.model';
import { SUGGESTION_QUERY_KEYS } from '../queries/suggestion-query-keys';
import { useRequestSuggestionAnalysisMutationOptions } from '../queries/suggestion.mutations';
import { SuggestionListSelect, useGetSuggestionsQueryOptions } from '../queries/suggestion.queries';
import { getNextAnalysisLabels } from '../utils/suggestion-schedule.view-model';

/** 제안 화면의 머리. 아래 제안 목록은 스크린이 잇는다 */
export function SuggestionStatus() {
  const isFocused = useIsFocused();
  const { data: list } = useSuspenseQuery({
    ...useGetSuggestionsQueryOptions(),
    subscribed: isFocused,
  });
  const status = AiSuggestionListPolicy.getStatus(list);

  useTrackView(
    'ai_suggestions_viewed',
    isFocused
      ? {
          key: status,
          params: { state: status, suggestion_count: list.suggestions.length },
        }
      : null,
  );

  return match(status)
    .with('HAS_SUGGESTIONS', () => (
      <SuggestionStatus.HasSuggestions count={list.suggestions.length} />
    ))
    .with('ANALYZING', () => <SuggestionStatus.Analyzing />)
    .with('DONE_FOR_TODAY', () => <SuggestionStatus.DoneForToday />)
    .with('NO_PATTERN_FOUND', () => <SuggestionStatus.NoPatternFound />)
    .with('UNAVAILABLE_TODAY', () => <SuggestionStatus.UnavailableToday />)
    .with('NEEDS_MORE_TODOS', () => <SuggestionStatus.NeedsMoreTodos />)
    .with('NEEDS_AI_CONSENT', () => <SuggestionStatus.NeedsAiConsent />)
    .with('WAITING_FOR_NEXT_RUN', () => (
      <SuggestionStatus.WaitingForNextRun canRequestNow={list.analysis.canRequestNow} />
    ))
    .exhaustive();
}

/** 제안 줄이 바로 아래 이어져 행동 줄 자리를 두지 않는다 */
function SuggestionStatusHasSuggestions({ count }: { count: number }) {
  const { t } = useTranslation('ai');
  return (
    <SuggestionStatus.Message
      title={t('suggestions.status.hasSuggestions', { count })}
      description={t('suggestions.status.hasSuggestionsDescription')}
    />
  );
}
SuggestionStatus.HasSuggestions = SuggestionStatusHasSuggestions;

function SuggestionStatusAnalyzing() {
  const { t } = useTranslation('ai');
  return (
    <SuggestionStatus.Message
      title={t('suggestions.status.analyzing')}
      description={t('suggestions.status.analyzingDescription')}
    >
      <SuggestionStatus.ActionRow>
        <Spinner size="sm" />
      </SuggestionStatus.ActionRow>
    </SuggestionStatus.Message>
  );
}
SuggestionStatus.Analyzing = SuggestionStatusAnalyzing;

function SuggestionStatusDoneForToday() {
  const { t } = useTranslation('ai');
  return <SuggestionStatus.NextAnalysis title={t('suggestions.status.doneForToday')} />;
}
SuggestionStatus.DoneForToday = SuggestionStatusDoneForToday;

function SuggestionStatusNoPatternFound() {
  const { t } = useTranslation('ai');
  return <SuggestionStatus.NextAnalysis title={t('suggestions.status.noPatternFound')} />;
}
SuggestionStatus.NoPatternFound = SuggestionStatusNoPatternFound;

function SuggestionStatusUnavailableToday() {
  const { t } = useTranslation('ai');
  const leaveToFeed = useSingleTap(() => dismissToTab('/feed'));

  return (
    <SuggestionStatus.NextAnalysis title={t('suggestions.status.unavailableToday')}>
      <Button size="sm" onPress={leaveToFeed}>
        {t('suggestions.status.goToTodos')}
      </Button>
    </SuggestionStatus.NextAnalysis>
  );
}
SuggestionStatus.UnavailableToday = SuggestionStatusUnavailableToday;

function SuggestionStatusNeedsMoreTodos() {
  const { t } = useTranslation('ai');
  const dateFormatContext = useDateFormatContext();
  // 할 일을 쓰는 원래 자리인 오늘 피드에서 시트를 열어 만든 할 일이 바로 뒤에 보이게 한다
  const leaveToFeed = useSingleTap(dismissToTab);

  const handleAddTodoPress = () =>
    leaveToFeed({ pathname: '/feed', params: { action: 'add-todo' } });

  return (
    <SuggestionStatus.Message
      title={t('suggestions.status.needsMoreTodos')}
      description={t('suggestions.status.needsMoreTodosDescription', {
        period: formatDayCountLabel(AI_SUGGESTION_LIMITS.ANALYSIS_PERIOD_DAYS, dateFormatContext),
      })}
    >
      <SuggestionStatus.ActionRow>
        <Button size="sm" onPress={handleAddTodoPress}>
          {t('suggestions.status.addTodo')}
        </Button>
      </SuggestionStatus.ActionRow>
    </SuggestionStatus.Message>
  );
}
SuggestionStatus.NeedsMoreTodos = SuggestionStatusNeedsMoreTodos;

function SuggestionStatusNeedsAiConsent() {
  const { t } = useTranslation('ai');
  const aiConsent = useAiDataSharingConsentGate();
  const { data: consent } = useSuspenseQuery(useGetConsentQueryOptions());
  const isRefreshingStatus = useIsFetching({ queryKey: SUGGESTION_QUERY_KEYS.list() }) > 0;

  // 동의 저장 뒤 상태를 다시 받는 동안만 틀을 둔다. 받은 상태가 여전히 동의 전이면 안내를 다시 보인다
  if (ConsentPolicy.hasAgreedToAiDataSharing(consent) && isRefreshingStatus) {
    return <StatusSkeleton />;
  }

  return (
    <SuggestionStatus.Message
      title={t('consent.notice.suggestions')}
      description={t('suggestions.status.needsAiConsentDescription')}
    >
      <SuggestionStatus.ActionRow>
        <Button size="sm" onPress={() => aiConsent.requestAgreement()}>
          {t('consent.notice.action')}
        </Button>
      </SuggestionStatus.ActionRow>
    </SuggestionStatus.Message>
  );
}
SuggestionStatus.NeedsAiConsent = SuggestionStatusNeedsAiConsent;

function SuggestionStatusWaitingForNextRun({ canRequestNow }: { canRequestNow: boolean }) {
  const { t } = useTranslation('ai');
  const { trackEvent } = useTrack();
  const fontScaledSize = useFontScaledSize();
  const requestAnalysis = useMutation(useRequestSuggestionAnalysisMutationOptions());

  // isPending은 다시 그린 뒤에야 켜져 같은 프레임의 두 번째 누름이 분석을 한 번 더 요청한다
  const handleRequestPress = useSingleTap(() => {
    trackEvent('ai_suggestion_analysis_requested', { source: 'suggestions_screen' });
    requestAnalysis.mutate();
  });

  return (
    <SuggestionStatus.NextAnalysis title={t('suggestions.status.waitingForNextRun')}>
      {canRequestNow && (
        <Button
          size="sm"
          accessibilityLabel={t('suggestions.status.requestNow')}
          isLoading={requestAnalysis.isPending}
          onPress={handleRequestPress}
        >
          <AiIcon
            width={fontScaledSize(16)}
            height={fontScaledSize(16)}
            colorClassName="text-accent-foreground"
          />
          <Button.Label>{t('suggestions.status.requestNow')}</Button.Label>
        </Button>
      )}
    </SuggestionStatus.NextAnalysis>
  );
}
SuggestionStatus.WaitingForNextRun = SuggestionStatusWaitingForNextRun;

interface MessageProps {
  title: string;
  description: string;
  children?: ReactNode;
}

function SuggestionStatusMessage({ title, description, children }: MessageProps) {
  return (
    <StatusLayout
      title={
        <H4 align="center" textBreakStrategy="highQuality">
          {title}
        </H4>
      }
      description={
        <Text size="b4" color="muted" align="center" textBreakStrategy="highQuality">
          {description}
        </Text>
      }
    >
      {children}
    </StatusLayout>
  );
}
SuggestionStatus.Message = SuggestionStatusMessage;

/** 다음 분석 시각 안내. 누를 것이 없는 상태도 버튼 자리를 비워 둔다 */
function SuggestionStatusNextAnalysis({
  title,
  children,
}: Pick<MessageProps, 'title' | 'children'>) {
  const { t } = useTranslation('ai');
  const dateFormatContext = useDateFormatContext();
  const isFocused = useIsFocused();
  const { data: nextAnalysisAt } = useSuspenseQuery({
    ...useGetSuggestionsQueryOptions(),
    select: SuggestionListSelect.nextAnalysisAt,
    subscribed: isFocused,
  });
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());

  return (
    <SuggestionStatus.Message
      title={title}
      description={t(
        'suggestions.status.nextAnalysisAt',
        getNextAnalysisLabels(nextAnalysisAt, preference.timeFormat, dateFormatContext),
      )}
    >
      <SuggestionStatus.ActionRow>{children}</SuggestionStatus.ActionRow>
    </SuggestionStatus.Message>
  );
}
SuggestionStatus.NextAnalysis = SuggestionStatusNextAnalysis;

/** 대기 → 분석 중 → 결과는 폴링으로 제자리에서 바뀌어 비어 있어도 같은 높이를 잡는다 */
function SuggestionStatusActionRow({ children }: { children?: ReactNode }) {
  return (
    <>
      <Spacing size={12} />
      <Box className="min-h-9 items-center justify-center">{children}</Box>
    </>
  );
}
SuggestionStatus.ActionRow = SuggestionStatusActionRow;

function SuggestionStatusFree() {
  const { t } = useTranslation('ai');
  return (
    <SuggestionStatus.Message
      title={t('suggestions.paywall.title')}
      description={t('suggestions.paywall.description')}
    />
  );
}
SuggestionStatus.Free = SuggestionStatusFree;

function SuggestionStatusLoading() {
  return <StatusSkeleton />;
}
SuggestionStatus.Loading = SuggestionStatusLoading;

function SuggestionStatusError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback placement="inline" reset={reset} />;
}
SuggestionStatus.Error = SuggestionStatusError;

interface StatusLayoutProps {
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
}

function StatusLayout({ title, description, children }: StatusLayoutProps) {
  return (
    <VStack align="center" className="px-5 pb-5">
      <TodoIllustration />
      <Spacing size={8} />
      {title}
      <Spacing size={4} />
      {description}
      {children}
    </VStack>
  );
}

function StatusSkeleton() {
  return (
    <StatusLayout
      title={<TextSkeleton size="t3" className="w-48" />}
      description={<TextSkeleton size="b4" className="w-56" />}
    >
      <SuggestionStatus.ActionRow />
    </StatusLayout>
  );
}
