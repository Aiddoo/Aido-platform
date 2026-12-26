import { AI_SUGGESTION_LIMITS } from '@aido/api/vocabulary';
import { ConsentPolicy } from '@src/features/identity/consent/domains/consent.model';
import { useAiDataSharingConsentGate } from '@src/features/identity/consent/hooks/use-ai-data-sharing-consent-gate';
import { useGetConsentQueryOptions } from '@src/features/identity/consent/queries/consent.queries';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useTrack, useTrackView } from '@src/shared/analytics';
import type { TimeFormat } from '@src/shared/date/format/date-format';
import { formatDayCountLabel } from '@src/shared/date/format/date-labels';
import type { Instant } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import {
  Box,
  Button,
  H4,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ScallopedContainer,
  Spacing,
  Text,
  TextSkeleton,
  TodoIllustration,
  VStack,
} from '@src/shared/ui';
import { useIsFetching, useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { Spinner } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import { match } from 'ts-pattern';

import { AiSuggestionListPolicy } from '../domains/ai-suggestion-list.model';
import { SUGGESTION_QUERY_KEYS } from '../queries/suggestion-query-keys';
import { useRequestSuggestionAnalysisMutationOptions } from '../queries/suggestion.mutations';
import { useGetSuggestionsQueryOptions } from '../queries/suggestion.queries';
import { getNextAnalysisLabels } from '../utils/suggestion-schedule.view-model';

/** 제안 영수증의 머리. 영수증 틀(ScallopedContainer)과 아래 제안 줄은 스크린이 잇는다 */
export function SuggestionStatus() {
  const isFocused = useIsFocused();
  const { data: list } = useSuspenseQuery({
    ...useGetSuggestionsQueryOptions(),
    subscribed: isFocused,
  });
  const analysis = list.analysis;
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
    .with('DONE_FOR_TODAY', () => (
      <SuggestionStatus.DoneForToday nextAnalysisAt={analysis?.nextAnalysisAt} />
    ))
    .with('NO_PATTERN_FOUND', () => (
      <SuggestionStatus.NoPatternFound nextAnalysisAt={analysis?.nextAnalysisAt} />
    ))
    .with('UNAVAILABLE_TODAY', () => (
      <SuggestionStatus.UnavailableToday nextAnalysisAt={analysis?.nextAnalysisAt} />
    ))
    .with('NEEDS_MORE_TODOS', () => <SuggestionStatus.NeedsMoreTodos />)
    .with('NEEDS_AI_CONSENT', () => <SuggestionStatus.NeedsAiConsent />)
    .with('WAITING_FOR_NEXT_RUN', () => (
      <SuggestionStatus.WaitingForNextRun
        canRequestNow={analysis?.canRequestNow ?? false}
        nextAnalysisAt={analysis?.nextAnalysisAt}
      />
    ))
    .exhaustive();
}

interface NextAnalysisProps {
  nextAnalysisAt?: Instant;
}

interface WaitingForNextRunProps extends NextAnalysisProps {
  canRequestNow: boolean;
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

function SuggestionStatusDoneForToday({ nextAnalysisAt }: NextAnalysisProps) {
  const { t } = useTranslation('ai');
  return (
    <NextAnalysisMessage
      title={t('suggestions.status.doneForToday')}
      nextAnalysisAt={nextAnalysisAt}
    />
  );
}
SuggestionStatus.DoneForToday = SuggestionStatusDoneForToday;

function SuggestionStatusNoPatternFound({ nextAnalysisAt }: NextAnalysisProps) {
  const { t } = useTranslation('ai');
  return (
    <NextAnalysisMessage
      title={t('suggestions.status.noPatternFound')}
      nextAnalysisAt={nextAnalysisAt}
    />
  );
}
SuggestionStatus.NoPatternFound = SuggestionStatusNoPatternFound;

function SuggestionStatusUnavailableToday({ nextAnalysisAt }: NextAnalysisProps) {
  const { t } = useTranslation('ai');
  return (
    <NextAnalysisMessage
      title={t('suggestions.status.unavailableToday')}
      nextAnalysisAt={nextAnalysisAt}
    />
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
        <Button size="small" display="inline" onPress={handleAddTodoPress}>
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
        <Button size="small" display="inline" onPress={() => aiConsent.requestAgreement()}>
          {t('consent.notice.action')}
        </Button>
      </SuggestionStatus.ActionRow>
    </SuggestionStatus.Message>
  );
}
SuggestionStatus.NeedsAiConsent = SuggestionStatusNeedsAiConsent;

function SuggestionStatusWaitingForNextRun({
  canRequestNow,
  nextAnalysisAt,
}: WaitingForNextRunProps) {
  const { t } = useTranslation('ai');
  const { trackEvent } = useTrack();
  const requestAnalysis = useMutation(useRequestSuggestionAnalysisMutationOptions());

  // isPending은 다시 그린 뒤에야 켜져 같은 프레임의 두 번째 누름이 분석을 한 번 더 요청한다
  const handleRequestPress = useSingleTap(() => {
    trackEvent('ai_suggestion_analysis_requested', { source: 'suggestions_screen' });
    requestAnalysis.mutate();
  });

  return (
    <NextAnalysisMessage
      title={t('suggestions.status.waitingForNextRun')}
      nextAnalysisAt={nextAnalysisAt}
    >
      {canRequestNow && (
        <Button
          size="small"
          display="inline"
          isLoading={requestAnalysis.isPending}
          onPress={handleRequestPress}
        >
          {t('suggestions.status.requestNow')}
        </Button>
      )}
    </NextAnalysisMessage>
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
        <H4 align="center" lineBreakStrategyIOS="hangul-word" textBreakStrategy="highQuality">
          {title}
        </H4>
      }
      description={
        <Text
          size="b4"
          shade={6}
          align="center"
          lineBreakStrategyIOS="hangul-word"
          textBreakStrategy="highQuality"
        >
          {description}
        </Text>
      }
    >
      {children}
    </StatusLayout>
  );
}
SuggestionStatus.Message = SuggestionStatusMessage;

interface NextAnalysisValueProps extends Omit<
  ComponentProps<typeof SuggestionStatus.Message>,
  'description'
> {
  nextAnalysisAt?: Instant;
  timeFormat: TimeFormat;
}

/** 다음 분석 시각 안내. 받은 표기로 그리고 설정을 조회하지 않는다 */
function SuggestionStatusNextAnalysis({
  nextAnalysisAt,
  timeFormat,
  children,
  ...props
}: NextAnalysisValueProps) {
  const { t } = useTranslation('ai');
  const dateFormatContext = useDateFormatContext();
  const description =
    nextAnalysisAt == null
      ? ''
      : t(
          'suggestions.status.nextAnalysisAt',
          getNextAnalysisLabels(nextAnalysisAt, timeFormat, dateFormatContext),
        );

  return (
    <SuggestionStatus.Message {...props} description={description}>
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
      <Box className="h-8 items-center justify-center">{children}</Box>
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
  return (
    <ScallopedContainer>
      <StatusSkeleton />
    </ScallopedContainer>
  );
}
SuggestionStatus.Loading = SuggestionStatusLoading;

function SuggestionStatusError({ reset }: QueryErrorFallbackProps) {
  return (
    <ScallopedContainer>
      <Box className="px-5 py-6">
        <QueryErrorFallback reset={reset} />
      </Box>
    </ScallopedContainer>
  );
}
SuggestionStatus.Error = SuggestionStatusError;

interface StatusLayoutProps {
  title: ReactNode;
  description: ReactNode;
  children?: ReactNode;
}

function StatusLayout({ title, description, children }: StatusLayoutProps) {
  return (
    <VStack align="center" className="px-5 pt-5 pb-5">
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

interface NextAnalysisMessageProps extends NextAnalysisProps {
  title: string;
  children?: ReactNode;
}

function NextAnalysisMessage({ title, nextAnalysisAt, children }: NextAnalysisMessageProps) {
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());

  return (
    <SuggestionStatus.NextAnalysis
      title={title}
      nextAnalysisAt={nextAnalysisAt}
      timeFormat={preference.timeFormat}
    >
      {children}
    </SuggestionStatus.NextAnalysis>
  );
}
