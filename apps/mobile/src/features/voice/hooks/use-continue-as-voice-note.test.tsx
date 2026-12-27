import { PLAN_CATALOG } from '@aido/api/vocabulary';
import '@src/shared/i18n/init';
import {
  createEntitlementSnapshot,
  ENTITLEMENT_NOW,
} from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { Button } from '@src/shared/ui';
import {
  createHttpClientStub,
  createSpeechRecognizerStub,
  createTestDi,
  createTestQueryClient,
  createVoiceNoteStorageFake,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { createVoiceTranscript } from '../domains/voice-transcript.model';
import { useContinueAsVoiceNote } from './use-continue-as-voice-note';

const ACCOUNT_ID = 'user-1';
const HEARD = {
  transcript: createVoiceTranscript({ sentences: ['내일 회의 준비하기'] }),
  elapsedMs: 58_000,
};
const DENIED = { status: 'denied', canAskAgain: true, missing: 'microphone' } as const;

interface ContinueProbeProps {
  onHandOff: () => void;
  onSettled: (result: { isHandedOff: boolean }) => void;
}

function ContinueProbe({ onHandOff, onSettled }: ContinueProbeProps) {
  const continueAsVoiceNote = useContinueAsVoiceNote();

  return (
    <Button
      onPress={() => {
        continueAsVoiceNote?.({ locale: 'ko-KR', heard: HEARD, onHandOff })
          .then(onSettled)
          .catch(jest.fn());
      }}
    >
      이어서
    </Button>
  );
}

async function renderContinue({ used = 0, isMicrophoneDenied = false } = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockReturnValue(new Promise(() => undefined));
  const speechRecognizer = createSpeechRecognizerStub();
  if (isMicrophoneDenied) {
    speechRecognizer.getPermission.mockResolvedValue(DENIED);
    speechRecognizer.requestPermission.mockResolvedValue(DENIED);
  }
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  queryClient.setQueryData(
    ENTITLEMENT_QUERY_KEYS.snapshot(),
    createEntitlementSnapshot({ used: { VOICE_NOTE: used } }),
  );
  const di = createTestDi({
    ports: { httpClient, queryClient, speechRecognizer, ...createVoiceNoteStorageFake().ports },
  });
  const onHandOff = jest.fn();
  const onSettled = jest.fn();

  await renderScreen(<ContinueProbe onHandOff={onHandOff} onSettled={onSettled} />, {
    di,
    withLocalDate: true,
    withOverlay: true,
  });

  return { di, speechRecognizer, onHandOff, onSettled };
}

describe('useContinueAsVoiceNote', () => {
  setupFakeTimersPerTest({ now: ENTITLEMENT_NOW, advanceTimers: true });

  it('들은 말을 녹음으로 남기고 그 녹음을 이어 듣는 화면을 연다', async () => {
    // Given
    const user = userEvent.setup();
    const { di, onHandOff, onSettled } = await renderContinue();

    // When
    await user.press(screen.getByRole('button', { name: '이어서' }));

    // Then
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    const [note] = di.voiceNoteDraftRepository.findAll(ACCOUNT_ID);
    expect(note?.sentences.map(({ text }) => text)).toEqual(['내일 회의 준비하기']);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/voice-notes/record',
      params: { draftId: note?.draftId, entry: 'quick_voice_upgrade' },
    });
    expect(onHandOff).toHaveBeenCalledWith({ isTextKept: true });
    expect(onSettled).toHaveBeenCalledWith({ isHandedOff: true });
  });

  it('한도에서 막혀도 들은 말은 녹음으로 남는다', async () => {
    // Given
    const user = userEvent.setup();
    const { di, speechRecognizer, onHandOff, onSettled } = await renderContinue({
      used: PLAN_CATALOG.VOICE_NOTE.free,
    });

    // When
    await user.press(screen.getByRole('button', { name: '이어서' }));

    // Then
    await waitFor(() => expect(onSettled).toHaveBeenCalledWith({ isHandedOff: false }));
    expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toHaveLength(1);
    expect(speechRecognizer.getPermission).not.toHaveBeenCalled();
    expect(onHandOff).not.toHaveBeenCalled();
  });

  it('권한에서 막힌 뒤 같은 말로 다시 눌러도 녹음은 하나다', async () => {
    // Given
    const user = userEvent.setup();
    const { di, speechRecognizer } = await renderContinue({ isMicrophoneDenied: true });
    await user.press(screen.getByRole('button', { name: '이어서' }));
    await waitFor(() => expect(speechRecognizer.requestPermission).toHaveBeenCalledTimes(1));
    speechRecognizer.getPermission.mockResolvedValue({ status: 'granted', canAskAgain: true });
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    // When
    await user.press(screen.getByRole('button', { name: '이어서' }));

    // Then
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toHaveLength(1);
  });
});
