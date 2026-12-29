import { PLAN_CATALOG } from '@aido/api/vocabulary';
import '@src/shared/i18n/init';
import {
  createEntitlementSnapshot,
  ENTITLEMENT_NOW,
} from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createConsent } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { CONSENT_QUERY_KEYS } from '@src/features/identity/consent/queries/consent-query-keys';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { Button } from '@src/shared/ui';
import {
  createAnalyticsStub,
  createErrorReporterStub,
  createHttpClientStub,
  createAppLoggerStub,
  createSpeechRecognizerStub,
  createTestQueryClient,
  createTestDi,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { screen, userEvent, waitFor } from '@testing-library/react-native';

import { useStartVoiceNote } from './use-start-voice-note';

const ACCOUNT_ID = 'user-1';
let logger: ReturnType<typeof createAppLoggerStub>;

beforeEach(() => {
  logger = createAppLoggerStub();
});

function StartProbe({ onReadyToRecord }: { onReadyToRecord: () => void }) {
  const start = useStartVoiceNote();

  return (
    <Button
      onPress={() => {
        start({
          entry: 'quick_voice_upgrade',
          onReadyToRecord,
        }).catch(jest.fn());
      }}
    >
      시작
    </Button>
  );
}

async function renderStart({ voiceNoteUsed }: { voiceNoteUsed?: number } = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockReturnValue(new Promise(() => undefined));
  const speechRecognizer = createSpeechRecognizerStub();
  const analytics = createAnalyticsStub();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  queryClient.setQueryData(CONSENT_QUERY_KEYS.detail(), createConsent());
  if (voiceNoteUsed != null) {
    queryClient.setQueryData(
      ENTITLEMENT_QUERY_KEYS.snapshot(),
      createEntitlementSnapshot({ used: { VOICE_NOTE: voiceNoteUsed } }),
    );
  }

  const onReadyToRecord = jest.fn();

  await renderScreen(<StartProbe onReadyToRecord={onReadyToRecord} />, {
    di: createTestDi({
      ports: {
        httpClient,
        speechRecognizer,
        analytics,
        errorReporter: createErrorReporterStub(),
        logger,
        queryClient,
      },
    }),
    withLocalDate: true,
    withOverlay: true,
  });

  return { speechRecognizer, analytics, onReadyToRecord };
}

describe('useStartVoiceNote', () => {
  // 화면을 떠난 뒤 오는 응답·동의 결과가 토스트를 띄워도 타이머가 테스트 밖에 남지 않게 한다
  setupFakeTimersPerTest({ now: ENTITLEMENT_NOW, advanceTimers: true });

  it('한도를 다 썼으면 한도 안내에서 멈추고 마이크를 묻지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, analytics } = await renderStart({
      voiceNoteUsed: PLAN_CATALOG.VOICE_NOTE.free,
    });

    // When
    await user.press(screen.getByRole('button', { name: '시작' }));

    // Then
    await waitFor(() =>
      expect(analytics.events).toContainEqual([
        'limit_reached_shown',
        expect.objectContaining({ surface: 'voice_note' }),
      ]),
    );
    expect(speechRecognizer.getPermission).not.toHaveBeenCalled();
  });

  it('AI 동의를 묻지 않고 마이크 권한만 확인한 뒤 녹음을 시작한다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, analytics, onReadyToRecord } = await renderStart();

    // When
    await user.press(screen.getByRole('button', { name: '시작' }));

    // Then
    await waitFor(() => expect(onReadyToRecord).toHaveBeenCalledTimes(1));
    expect(speechRecognizer.getPermission).toHaveBeenCalledWith('note', 'ko-KR');
    expect(screen.queryByTestId('ai-consent-sheet')).toBeNull();
    expect(analytics.events).toContainEqual([
      'voice_capture_start_tapped',
      {
        mode: 'note',
        entry: 'quick_voice_upgrade',
      },
    ]);
  });

  it('마이크 권한을 얻지 못하면 녹음을 시작하지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { speechRecognizer, onReadyToRecord } = await renderStart();
    speechRecognizer.getPermission.mockResolvedValue({
      status: 'denied',
      canAskAgain: true,
      missing: 'microphone',
    });
    speechRecognizer.requestPermission.mockResolvedValue({
      status: 'denied',
      canAskAgain: true,
      missing: 'microphone',
    });

    // When
    await user.press(screen.getByRole('button', { name: '시작' }));

    // Then
    await waitFor(() => expect(speechRecognizer.requestPermission).toHaveBeenCalled());
    expect(onReadyToRecord).not.toHaveBeenCalled();
  });
});
