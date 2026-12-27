import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { VoiceNoteDigest } from '@src/features/voice/components/voice-note-digest';
import { VoiceNoteDigesting } from '@src/features/voice/components/voice-note-digesting';
import { VoiceNoteOffline } from '@src/features/voice/components/voice-note-offline';
import { VoiceNotePlanTodos } from '@src/features/voice/components/voice-note-result/voice-note-plan-todos';
import { VoiceNoteResult } from '@src/features/voice/components/voice-note-result/voice-note-result';
import { VoiceNoteSoundOnly } from '@src/features/voice/components/voice-note-sound-only';
import type { VoiceNoteStatus } from '@src/features/voice/domains/voice-note.model';
import { useCurrentVoiceNoteStage } from '@src/features/voice/hooks/use-current-voice-note-stage';
import { useFetchReadyDigest } from '@src/features/voice/hooks/use-fetch-ready-digest';
import { useMarkDigestAnnounced } from '@src/features/voice/hooks/use-mark-digest-announced';
import type { AddedPlan } from '@src/features/voice/hooks/use-undo-added-plan';
import { useVoiceNoteDraftId } from '@src/features/voice/hooks/use-voice-note-params';
import { voiceNoteParamsSchema } from '@src/features/voice/schemas/voice-note-params.schema';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import { useRouteParamsOrRedirect } from '@src/shared/hooks/use-route-params-or-redirect';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  QueryErrorBoundary,
  Result,
  StyledSafeAreaView,
  VStack,
  MemoIllustration,
} from '@src/shared/ui';
import { Stack, useRouter } from 'expo-router';
import { Suspense, useEffect, useEffectEvent, useState } from 'react';
import { match } from 'ts-pattern';

export default function VoiceNoteRoute() {
  const route = useRouteParamsOrRedirect(voiceNoteParamsSchema, { fallbackHref: '/feed' });

  if (route.redirect != null) {
    return route.redirect;
  }

  return <VoiceNoteScreen />;
}

function VoiceNoteScreen() {
  const [draftId] = useVoiceNoteDraftId();

  return (
    <StyledSafeAreaView edges={['left', 'right', 'bottom']} className="flex-1 bg-background">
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
  useFetchReadyDigest(accountId);
  useMarkCurrentDigestSeen(accountId, stage);
  // 탭을 오가도 되돌릴 수 있게 화면이 갖는다. 다른 화면에서 고친 할 일을 지우지 않게 화면을 떠나면 비운다
  const [addedPlan, setAddedPlan] = useState<AddedPlan | null>(null);
  useOnScreenBlur(() => setAddedPlan(null));

  return (
    <VStack flex={1} className="px-4 pt-2">
      {match(stage)
        .with('missing', () => <VoiceNoteScreen.NotFound />)
        .with('not-digested', 'digest-failed', () => <VoiceNoteDigest />)
        .with('digesting', () => <VoiceNoteDigesting />)
        .with('sound-only', () => <VoiceNoteSoundOnly />)
        .with('digested', () => (
          <VoiceNoteResult
            planTodos={
              <QueryErrorBoundary fallback={VoiceNotePlanTodos.Error}>
                <Suspense fallback={<VoiceNotePlanTodos.Loading />}>
                  <VoiceNotePlanTodos added={addedPlan} onAdd={setAddedPlan} />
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

/** 결과나 실패를 이 화면에서 보았으면 할 일 화면의 고양이가 같은 말을 또 하지 않는다 */
function useMarkCurrentDigestSeen(accountId: string, stage: 'missing' | VoiceNoteStatus) {
  const [draftId] = useVoiceNoteDraftId();
  const markAnnounced = useMarkDigestAnnounced(accountId);
  const markSeen = useEffectEvent(() => markAnnounced(draftId));

  useEffect(() => {
    markSeen();
  }, [stage]);
}

/** 헤더는 레이아웃이 미리 그려 받은 뒤에 밀리지 않는다. 오프라인이면 연결을 기다린다고 알린다 */
function VoiceNoteScreenLoading() {
  const isOnline = useIsOnline();

  return match(isOnline)
    .with(true, () => (
      // 단계는 내 정보를 받아야 알아 정리 전 노트도 결과 모양으로 기다린다. 내 정보가 캐시에 없을 때(콜드 딥링크)만 보인다
      <VStack flex={1} className="px-4 pt-2">
        <VoiceNoteResult.Loading planTodos={<VoiceNotePlanTodos.Loading />} />
      </VStack>
    ))
    .with(false, () => <VoiceNoteOffline className="px-4" />)
    .exhaustive();
}
VoiceNoteScreen.Loading = VoiceNoteScreenLoading;

function VoiceNoteScreenNotFound() {
  const { t } = useTranslation('voiceNote');
  const router = useRouter();
  const openRecordings = useSingleTap(() => router.replace('/voice-notes'));

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Result
        icon={<MemoIllustration />}
        title={t('result.notFound')}
        button={
          <Result.Button onPress={openRecordings}>{t('result.viewRecordings')}</Result.Button>
        }
        testID="voice-note-not-found"
      />
    </>
  );
}
VoiceNoteScreen.NotFound = VoiceNoteScreenNotFound;
