import { createCaptureState } from '../__tests__/voice.fixtures';
import { VoiceCaptureProgressPolicy } from './voice-capture-progress.model';

const NOW = 100_000;

describe('VoiceCaptureProgressPolicy', () => {
  describe('isWrappingUp', () => {
    it('듣기를 마무리하거나 글자를 넘기는 동안에만 마무리 중으로 본다', () => {
      // Given
      const states = [
        createCaptureState({ status: 'finalizing' }),
        createCaptureState({ status: 'captured' }),
        createCaptureState({ status: 'paused', cause: 'app-background' }),
      ];

      // When
      const results = states.map((state) => VoiceCaptureProgressPolicy.isWrappingUp(state));

      // Then
      expect(results).toEqual([true, true, false]);
    });
  });

  describe('getElapsedMs', () => {
    it('듣는 중이면 앞서 들은 시간에 이번 구간에 지난 시간을 더한다', () => {
      // Given
      const state = createCaptureState({
        status: 'listening',
        elapsedMs: 3_000,
        listeningSince: NOW - 2_500,
      });

      // When
      const elapsedMs = VoiceCaptureProgressPolicy.getElapsedMs(state, NOW);

      // Then
      expect(elapsedMs).toBe(5_500);
    });

    it('듣기 시작한 순간이면 앞서 들은 시간만이다', () => {
      // Given
      const state = createCaptureState({
        status: 'listening',
        elapsedMs: 3_000,
        listeningSince: NOW,
      });

      // When
      const elapsedMs = VoiceCaptureProgressPolicy.getElapsedMs(state, NOW);

      // Then
      expect(elapsedMs).toBe(3_000);
    });

    it('기기 시계가 시작보다 앞서도 시간을 빼지 않는다', () => {
      // Given
      const state = createCaptureState({
        status: 'listening',
        elapsedMs: 3_000,
        listeningSince: NOW + 1_000,
      });

      // When
      const elapsedMs = VoiceCaptureProgressPolicy.getElapsedMs(state, NOW);

      // Then
      expect(elapsedMs).toBe(3_000);
    });

    it('멈춘 상태는 시간이 흘러도 저장한 시간 그대로다', () => {
      // Given
      const state = createCaptureState({ status: 'paused', cause: 'user', elapsedMs: 7_000 });

      // When
      const elapsedMs = VoiceCaptureProgressPolicy.getElapsedMs(state, NOW + 60_000);

      // Then
      expect(elapsedMs).toBe(7_000);
    });
  });

  describe('hasEndedEmpty', () => {
    it.each([
      { from: { status: 'finalizing' }, to: { status: 'idle' }, expected: true },
      { from: { status: 'preparing' }, to: { status: 'idle' }, expected: true },
      { from: { status: 'failed', reason: 'unknown' }, to: { status: 'idle' }, expected: true },
      { from: { status: 'idle' }, to: { status: 'idle' }, expected: false },
      { from: { status: 'captured' }, to: { status: 'idle' }, expected: false },
      { from: { status: 'finalizing' }, to: { status: 'captured' }, expected: false },
    ] as const)(
      '$from.status에서 $to.status가 되면 들은 글자 없이 끝났는지는 $expected다',
      ({ from, to, expected }) => {
        // Given
        const previous = createCaptureState(from);
        const state = createCaptureState(to);

        // When
        const result = VoiceCaptureProgressPolicy.hasEndedEmpty(state, { previous });

        // Then
        expect(result).toBe(expected);
      },
    );
  });
});
