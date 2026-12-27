import { toInstant } from '@src/shared/date/instant';

import {
  createSentNudgeAvailability,
  type NudgeAvailability,
  NudgeAvailabilityPolicy,
  type NudgeAvailabilityState,
} from './nudge-availability.model';

const AVAILABLE_AT = toInstant('2027-01-05T03:00:00.000Z');

describe('NudgeAvailabilityPolicy', () => {
  describe('getState', () => {
    it.each<{ name: string; availability: NudgeAvailability; expected: NudgeAvailabilityState }>([
      {
        name: '보낼 수 있으면',
        availability: { state: 'AVAILABLE', availableAt: null },
        expected: 'AVAILABLE',
      },
      {
        name: '보냈고 다시 열리기 전이면',
        availability: { state: 'SENT', availableAt: toInstant('2027-01-05T03:00:00.001Z') },
        expected: 'SENT',
      },
      {
        name: '보냈고 다시 열리는 순간이면',
        availability: { state: 'SENT', availableAt: AVAILABLE_AT },
        expected: 'AVAILABLE',
      },
      {
        name: '보낼 대상이 아니면',
        availability: { state: 'UNAVAILABLE', availableAt: null },
        expected: 'UNAVAILABLE',
      },
    ])('$name $expected', ({ availability, expected }) => {
      // When
      const state = NudgeAvailabilityPolicy.getState(availability, AVAILABLE_AT);

      // Then
      expect(state).toBe(expected);
    });
  });

  describe('canNudge', () => {
    it.each<{ name: string; now: string; expected: boolean }>([
      { name: '다시 열리기 1밀리초 전', now: '2027-01-05T02:59:59.999Z', expected: false },
      { name: '정확히 다시 열리는 순간', now: '2027-01-05T03:00:00.000Z', expected: true },
      { name: '다시 열리고 1밀리초 뒤', now: '2027-01-05T03:00:00.001Z', expected: true },
    ])('보낸 콕은 $name이면 $expected', ({ now, expected }) => {
      // Given
      const availability: NudgeAvailability = { state: 'SENT', availableAt: AVAILABLE_AT };

      // When
      const canNudge = NudgeAvailabilityPolicy.canNudge(availability, toInstant(now));

      // Then
      expect(canNudge).toBe(expected);
    });

    it.each<{ name: string; availability: NudgeAvailability; expected: boolean }>([
      {
        name: '보낼 수 있으면',
        availability: { state: 'AVAILABLE', availableAt: null },
        expected: true,
      },
      {
        name: '보낼 대상이 아니면 시각이 지났어도',
        availability: { state: 'UNAVAILABLE', availableAt: toInstant('2027-01-04T00:00:00.000Z') },
        expected: false,
      },
      {
        name: '방금 보내 다시 보낼 시각을 모르면',
        availability: createSentNudgeAvailability(),
        expected: false,
      },
    ])('$name $expected', ({ availability, expected }) => {
      // When
      const canNudge = NudgeAvailabilityPolicy.canNudge(availability, AVAILABLE_AT);

      // Then
      expect(canNudge).toBe(expected);
    });
  });
});
