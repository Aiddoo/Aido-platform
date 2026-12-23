import '@src/shared/i18n/init';
import {
  createCaptureState,
  createPlannedMemo,
  createVoicePlan,
} from '@src/features/voice/__tests__/voice.fixtures';
import {
  VoiceCapturePolicy,
  type VoiceCaptureState,
} from '@src/features/voice/domains/voice-capture.model';
import type { VoicePlan } from '@src/features/voice/domains/voice-plan.model';
import { renderScreenHook } from '@src/testing/render';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { useQuickVoiceDismiss } from './use-quick-voice-dismiss';

function createReview(actions: VoicePlan['actions'], isCharged = true): VoiceCaptureState {
  return VoiceCapturePolicy.reduceVoiceCapture(createCaptureState({ status: 'planning' }), {
    type: 'planned',
    result: { plan: createVoicePlan(...actions), isCharged },
  });
}

async function renderQuickVoiceDismiss(state: VoiceCaptureState) {
  const onCancelCapture = jest.fn<void, []>();
  const onCancelPlanning = jest.fn<void, []>();
  const onDiscardPlan = jest.fn<void, []>();
  const { result } = await renderScreenHook(
    () => useQuickVoiceDismiss({ state, onCancelCapture, onCancelPlanning, onDiscardPlan }),
    { withOverlay: true },
  );

  return { result, onCancelCapture, onCancelPlanning, onDiscardPlan };
}

describe('useQuickVoiceDismiss', () => {
  it.each([
    { name: '듣기 전', state: createCaptureState({ status: 'idle' }), isDraggable: true },
    {
      name: '실패한 뒤',
      state: createCaptureState({ status: 'failed', reason: 'planning-failed' }),
      isDraggable: true,
    },
    { name: '고를 카드가 없는 계획', state: createReview([]), isDraggable: false },
  ])('$name에는 잃을 것이 없어 시트가 그대로 닫힌다', async ({ state, isDraggable }) => {
    // When
    const { result } = await renderQuickVoiceDismiss(state);

    // Then
    expect(result.current).toEqual({ isDraggable, onDismissRequest: undefined });
  });

  it.each([
    createCaptureState({ status: 'preparing' }),
    createCaptureState({ status: 'listening', listeningSince: 0 }),
    createCaptureState({ status: 'paused', cause: 'user' }),
    createCaptureState({ status: 'finalizing' }),
  ])('$status 중에는 X처럼 듣기를 취소하고 끌어서 닫을 수 없다', async (state) => {
    // Given
    const { result, onCancelCapture, onCancelPlanning } = await renderQuickVoiceDismiss(state);

    // When
    await act(async () => result.current.onDismissRequest?.());

    // Then
    expect(result.current.isDraggable).toBe(false);
    expect(onCancelCapture).toHaveBeenCalledTimes(1);
    expect(onCancelPlanning).not.toHaveBeenCalled();
  });

  it('정리하는 중에는 X처럼 정리를 그만두고 끌어서 닫을 수 없다', async () => {
    // Given
    const { result, onCancelCapture, onCancelPlanning } = await renderQuickVoiceDismiss(
      createCaptureState({ status: 'planning' }),
    );

    // When
    await act(async () => result.current.onDismissRequest?.());

    // Then
    expect(result.current.isDraggable).toBe(false);
    expect(onCancelPlanning).toHaveBeenCalledTimes(1);
    expect(onCancelCapture).not.toHaveBeenCalled();
  });

  it.each([
    {
      isCharged: true,
      description: '닫으면 이 계획은 다시 볼 수 없고, 쓴 횟수도 돌아오지 않아요.',
    },
    { isCharged: false, description: '닫으면 이 계획은 다시 볼 수 없어요.' },
  ])(
    '고를 카드가 있으면 버릴지 묻고 확인해야 버린다(횟수 차감 $isCharged)',
    async ({ isCharged, description }) => {
      // Given
      const { result, onDiscardPlan } = await renderQuickVoiceDismiss(
        createReview([createPlannedMemo()], isCharged),
      );

      // When
      await act(async () => result.current.onDismissRequest?.());

      // Then
      expect(result.current.isDraggable).toBe(false);
      expect(await screen.findByText(description)).toBeOnTheScreen();
      expect(onDiscardPlan).not.toHaveBeenCalled();

      // When
      await fireEvent.press(screen.getByText('닫기'));

      // Then
      await waitFor(() => expect(onDiscardPlan).toHaveBeenCalledTimes(1));
    },
  );

  it('버릴지 물을 때 계속 고르기를 누르면 계획이 남는다', async () => {
    // Given
    const { result, onDiscardPlan } = await renderQuickVoiceDismiss(
      createReview([createPlannedMemo()]),
    );
    await act(async () => result.current.onDismissRequest?.());

    // When
    await fireEvent.press(await screen.findByText('계속 고르기'));

    // Then
    await waitFor(() => expect(screen.queryByText('이 계획을 닫을까요?')).toBeNull());
    expect(onDiscardPlan).not.toHaveBeenCalled();
  });
});
