import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useRefreshMemos } from '@src/features/notes/memo/hooks/use-refresh-memos';
import { VoiceNoteDigest } from '@src/features/voice/components/voice-note-digest';
import { VoiceNoteOffline } from '@src/features/voice/components/voice-note-offline';
import { VoiceNotePlanTodos } from '@src/features/voice/components/voice-note-result/voice-note-plan-todos';
import { VoiceNoteResult } from '@src/features/voice/components/voice-note-result/voice-note-result';
import { useCurrentVoiceNoteStage } from '@src/features/voice/hooks/use-current-voice-note-stage';
import { useVoiceNoteDraftId } from '@src/features/voice/hooks/use-voice-note-params';
import { voiceNoteParamsSchema } from '@src/features/voice/schemas/voice-note-params.schema';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useRouteParamsOrRedirect } from '@src/shared/hooks/use-route-params-or-redirect';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import {
  MemoIllustration,
  QueryErrorBoundary,
  Result,
  StyledSafeAreaView,
  VStack,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

export default function VoiceNoteRoute() {
  const route = useRouteParamsOrRedirect(voiceNoteParamsSchema, { fallbackHref: '/memo' });

  if (route.redirect != null) {
    return route.redirect;
  }

  return <VoiceNoteScreen />;
}

function VoiceNoteScreen() {
  const [draftId] = useVoiceNoteDraftId();

  return (
    <StyledSafeAreaView edges={['left', 'right', 'bottom']} className="flex-1 bg-white">
      <QueryErrorBoundary fallback={VoiceNoteResult.Error} resetKeys={[draftId]}>
        <Suspense fallback={<VoiceNoteScreen.Loading />}>
          <VoiceNoteScreen.Stage key={draftId} />
        </Suspense>
      </QueryErrorBoundary>
    </StyledSafeAreaView>
  );
}

function VoiceNoteScreenStage() {
  const accountId = useSuspenseMyAccountId();
  const stage = useCurrentVoiceNoteStage(accountId);
  const refreshMemos = useRefreshMemos();

  return (
    <VStack flex={1} className="px-4 pt-2">
      {match(stage)
        .with('missing', () => <VoiceNoteScreen.NotFound />)
        .with('recorded', () => <VoiceNoteDigest onMemoChanged={refreshMemos} />)
        .with('digested', () => (
          <VoiceNoteResult
            onMemoChanged={refreshMemos}
            planTodos={
              <QueryErrorBoundary fallback={VoiceNotePlanTodos.Error}>
                <Suspense fallback={<VoiceNotePlanTodos.Loading className="flex-1 pb-3" />}>
                  <VoiceNotePlanTodos className="flex-1 pb-3" onMemoChanged={refreshMemos} />
                </Suspense>
              </QueryErrorBoundary>
            }
          />
        ))
        .exhaustive()}
    </VStack>
  );
}
VoiceNoteScreen.Stage = VoiceNoteScreenStage;

/** 헤더는 레이아웃이 미리 그려 받은 뒤에 밀리지 않는다. 오프라인이면 연결을 기다린다고 알린다 */
function VoiceNoteScreenLoading() {
  const isOnline = useIsOnline();

  return match(isOnline)
    .with(true, () => (
      // 단계는 내 정보를 받아야 알아 정리 전 노트도 결과 모양으로 기다린다. 내 정보가 캐시에 없을 때(콜드 딥링크)만 보인다
      <VStack flex={1} className="px-4 pt-2">
        <VoiceNoteResult.Loading
          planTodos={<VoiceNotePlanTodos.Loading className="flex-1 pb-3" />}
        />
      </VStack>
    ))
    .with(false, () => <VoiceNoteOffline className="px-4" />)
    .exhaustive();
}
VoiceNoteScreen.Loading = VoiceNoteScreenLoading;

function VoiceNoteScreenNotFound() {
  const { t } = useTranslation('voiceNote');
  const leaveToMemos = useSingleTap(() => dismissToTab('/memo'));

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Result
        icon={<MemoIllustration />}
        title={t('result.notFound')}
        description={t('result.notFoundDescription')}
        button={<Result.Button onPress={leaveToMemos}>{t('result.goToMemos')}</Result.Button>}
        testID="voice-note-not-found"
      />
    </>
  );
}
VoiceNoteScreen.NotFound = VoiceNoteScreenNotFound;
