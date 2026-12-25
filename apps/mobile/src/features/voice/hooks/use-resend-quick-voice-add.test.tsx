import { ErrorCode } from '@aido/api/errors';
import '@src/shared/i18n/init';
import type { ApiError } from '@src/core/errors/api-error';
import { fail, ok, type Result } from '@src/core/errors/result';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { toInstant } from '@src/shared/date/instant';
import { NetworkError } from '@src/shared/errors';
import {
  createApiError,
  createHttpClientStub,
  createTestDi,
  createTestQueryClient,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { waitFor } from '@testing-library/react-native';

import {
  createAppliedPlanDto,
  createPlanApplyRequest,
  createSpokenDraft,
} from '../__tests__/voice.fixtures';
import type { QuickVoiceDraft } from '../domains/quick-voice-draft.model';
import { useResendQuickVoiceAdd } from './use-resend-quick-voice-add';

const ACCOUNT_ID = 'user-1';
const NOW = toInstant('2026-11-05T04:00:00.000Z');

function ResendProbe() {
  useResendQuickVoiceAdd();

  return null;
}

async function renderResend({
  draft,
  respond,
}: {
  draft: QuickVoiceDraft;
  respond: () => Promise<Result<unknown, ApiError>>;
}) {
  const httpClient = createHttpClientStub();
  httpClient.post.mockImplementation(respond);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  const di = createTestDi({ ports: { httpClient, queryClient } });
  di.quickVoiceDraftService.save(ACCOUNT_ID, draft);
  await renderScreen(<ResendProbe />, { di, withOverlay: true });

  return { httpClient, findDraft: () => di.quickVoiceDraftService.find(ACCOUNT_ID) };
}

describe('useResendQuickVoiceAdd', () => {
  setupFakeTimersPerTest({ now: new Date(NOW), advanceTimers: true });

  const sentDraft = createSpokenDraft({
    stage: 'adding',
    applyRequest: createPlanApplyRequest({ idempotencyKey: 'apply-1' }),
  });

  it('저장하다 앱이 꺼졌으면 보낸 그대로 같은 키로 한 번만 다시 보내고 기록을 지운다', async () => {
    // When
    const { httpClient, findDraft } = await renderResend({
      draft: sentDraft,
      respond: async () => ok(createAppliedPlanDto(['영양제 먹기'])),
    });

    // Then
    await waitFor(() => expect(findDraft()).toBeNull());
    expect(httpClient.post).toHaveBeenCalledTimes(1);
    expect(httpClient.post).toHaveBeenCalledWith(
      'v1/action-plans/apply',
      expect.objectContaining({
        source: 'QUICK_VOICE',
        actions: [expect.objectContaining({ title: '영양제 먹기' })],
      }),
      { headers: { 'Idempotency-Key': 'apply-1' } },
    );
  });

  it('또 답을 받지 못하면 저장됐는지 모르므로 보낸 채로 두어 다음에 켤 때 다시 묻는다', async () => {
    // When
    const { httpClient, findDraft } = await renderResend({
      draft: sentDraft,
      respond: () => Promise.reject(new NetworkError()),
    });

    // Then
    await waitFor(() => expect(httpClient.post).toHaveBeenCalledTimes(1));
    expect(findDraft()?.applyRequest?.status).toBe('sent');
  });

  it('서버가 거절하면 저장되지 않은 것이 분명해 사람이 다시 고르게 둔다', async () => {
    // When
    const { findDraft } = await renderResend({
      draft: sentDraft,
      respond: async () => fail(createApiError(ErrorCode.AI_1315, { message: '카테고리 없음' })),
    });

    // Then
    await waitFor(() => expect(findDraft()?.applyRequest?.status).toBe('failed'));
  });

  it.each([
    {
      scenario: '나누다 꺼진 말은 횟수가 줄 수 있어 스스로 보내지 않는다',
      draft: createSpokenDraft({
        stage: 'splitting',
        planRequest: { idempotencyKey: 'plan-1', fingerprint: 'f' },
      }),
    },
    {
      scenario: '24시간이 지난 저장은 보내지 않는다',
      draft: { ...sentDraft, spokenAt: toInstant('2026-11-04T04:00:00.000Z') },
    },
  ])('$scenario', async ({ draft }) => {
    // When
    const { httpClient } = await renderResend({
      draft,
      respond: async () => ok(createAppliedPlanDto([])),
    });

    // Then
    expect(httpClient.post).not.toHaveBeenCalled();
  });
});
