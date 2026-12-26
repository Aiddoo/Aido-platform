import { DAY_MS } from '@src/shared/constants/time-units';
import { fromEpochMs, toEpochMs, toInstant } from '@src/shared/date/instant';

import { createPushPermission } from '../__tests__/notification.fixtures';
import {
  isPromptSnoozed,
  type PushPermission,
  PushPermissionPolicy,
} from './push-permission.model';

const NOW = toInstant('2026-11-04T09:00:00.000Z');
const shiftedFromNow = (ms: number) => fromEpochMs(toEpochMs(NOW) + ms);

describe('isPromptSnoozed', () => {
  it.each([
    ['닫은 적이 없으면 숨기지 않는다', null, false],
    ['닫은 지 14일이 되기 직전까지 숨긴다', shiftedFromNow(-14 * DAY_MS + 1), true],
    ['닫은 지 14일째부터 숨기지 않는다', shiftedFromNow(-14 * DAY_MS), false],
  ])('%s', (_label, dismissedAt, expected) => {
    // When
    const result = isPromptSnoozed(dismissedAt, NOW);

    // Then
    expect(result).toBe(expected);
  });
});

describe('PushPermissionPolicy', () => {
  describe('getNextStep', () => {
    it('iOS 임시 허용은 알림이 오므로 앱 설정만 켜져 있으면 더 할 일이 없다', () => {
      // Given
      const permission = createPushPermission({ status: 'PROVISIONAL', canAskAgain: true });

      // When
      const step = PushPermissionPolicy.getNextStep(permission, { pushEnabled: true });

      // Then
      expect(step).toBe('NONE');
    });

    it('OS는 허용했지만 앱 푸시 설정을 껐으면 앱 안에서 켜게 한다', () => {
      // Given
      const permission = createPushPermission({ status: 'GRANTED' });

      // When
      const step = PushPermissionPolicy.getNextStep(permission, { pushEnabled: false });

      // Then
      expect(step).toBe('ENABLE_IN_APP');
    });

    it('아직 묻지 않았으면 앱 안에서 먼저 묻는다', () => {
      // Given
      const permission = createPushPermission({ status: 'NOT_DETERMINED', canAskAgain: true });

      // When
      const step = PushPermissionPolicy.getNextStep(permission, { pushEnabled: true });

      // Then
      expect(step).toBe('ASK');
    });

    it('Android에서 한 번 거절했어도 다시 물을 수 있으면 시스템 창을 띄운다', () => {
      // Given
      const permission = createPushPermission({ status: 'DENIED', canAskAgain: true });

      // When
      const step = PushPermissionPolicy.getNextStep(permission, { pushEnabled: true });

      // Then
      expect(step).toBe('REQUEST_SYSTEM');
    });

    it('거절했고 다시 물을 수 없으면 설정 앱으로 보낸다', () => {
      // Given
      const permission = createPushPermission({ status: 'DENIED', canAskAgain: false });

      // When
      const step = PushPermissionPolicy.getNextStep(permission, { pushEnabled: true });

      // Then
      expect(step).toBe('OPEN_SETTINGS');
    });
  });

  describe('getDeviceStep', () => {
    it('기기가 허용했으면 앱 안 푸시 설정과 상관없이 기기에서 할 일이 없다', () => {
      // Given
      const permission = createPushPermission({ status: 'GRANTED' });

      // When
      const step = PushPermissionPolicy.getDeviceStep(permission);

      // Then
      expect(step).toBe('NONE');
    });
  });

  describe('isPushDeliverable', () => {
    it.each([
      ['GRANTED', true],
      ['PROVISIONAL', true],
      ['DENIED', false],
      ['NOT_DETERMINED', false],
    ] as const)('권한이 %s면 푸시를 받을 수 있는지는 %s다', (status, expected) => {
      // Given
      const permission = createPushPermission({ status });

      // When
      const result = PushPermissionPolicy.isPushDeliverable(permission);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('canRequestSystemDialog', () => {
    it('이미 허용했으면 시스템 창을 다시 띄우지 않는다', () => {
      // Given
      const permission = createPushPermission({ status: 'PROVISIONAL', canAskAgain: true });

      // When
      const result = PushPermissionPolicy.canRequestSystemDialog(permission);

      // Then
      expect(result).toBe(false);
    });
  });

  describe('isDenied', () => {
    it.each([
      ['거절했으면 다시 물을 수 있어도 거절이다', { status: 'DENIED', canAskAgain: true }, true],
      ['아직 묻지 않았으면 거절이 아니다', { status: 'NOT_DETERMINED', canAskAgain: true }, false],
      ['허용했으면 거절이 아니다', { status: 'GRANTED', canAskAgain: true }, false],
      [
        'iOS 임시 허용은 알림이 오므로 거절이 아니다',
        { status: 'PROVISIONAL', canAskAgain: true },
        false,
      ],
    ] as const satisfies ReadonlyArray<readonly [string, PushPermission, boolean]>)(
      '%s',
      (_case, permission, expected) => {
        // When
        const result = PushPermissionPolicy.isDenied(permission);

        // Then
        expect(result).toBe(expected);
      },
    );
  });

  describe('canAskAfterSignup', () => {
    const NOT_ASKED = createPushPermission({ status: 'NOT_DETERMINED', canAskAgain: true });
    const SIGNED_UP_AT = toInstant('2026-11-04T08:00:00.000Z');

    it.each([
      ['가입 직후 아직 묻지 않았으면 묻는다', NOT_ASKED, SIGNED_UP_AT, null, true],
      ['묻기를 미뤘으면 다시 묻지 않는다', NOT_ASKED, SIGNED_UP_AT, NOW, false],
      [
        '이미 허용했으면 묻지 않는다',
        createPushPermission({ status: 'GRANTED' }),
        SIGNED_UP_AT,
        null,
        false,
      ],
      [
        '이미 거절했으면 묻지 않는다',
        createPushPermission({ status: 'DENIED', canAskAgain: false }),
        SIGNED_UP_AT,
        null,
        false,
      ],
      ['가입한 지 하루가 되기 직전까지 묻는다', NOT_ASKED, shiftedFromNow(-DAY_MS + 1), null, true],
      ['가입한 지 하루가 되면 묻지 않는다', NOT_ASKED, shiftedFromNow(-DAY_MS), null, false],
      ['가입 시각이 기기 시각보다 뒤면 묻지 않는다', NOT_ASKED, shiftedFromNow(1), null, false],
    ] as const)('%s', (_label, permission, signedUpAt, deferredAt, expected) => {
      // When
      const result = PushPermissionPolicy.canAskAfterSignup(permission, {
        signedUpAt,
        deferredAt,
        now: NOW,
      });

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('canReceivePush', () => {
    it.each([
      ['GRANTED', true, true],
      ['PROVISIONAL', true, true],
      ['GRANTED', false, false],
      ['DENIED', true, false],
      ['NOT_DETERMINED', true, false],
    ] as const)(
      '권한 %s, 앱 푸시 %s면 할 일 알림이 닿는지는 %s다',
      (status, pushEnabled, expected) => {
        // When
        const result = PushPermissionPolicy.canReceivePush(createPushPermission({ status }), {
          pushEnabled,
        });

        // Then
        expect(result).toBe(expected);
      },
    );
  });

  describe('isUndecided', () => {
    it('아직 묻지 않은 권한이면 시스템 창을 띄울 차례다', () => {
      // Given
      const permission = createPushPermission({ status: 'NOT_DETERMINED' });

      // When
      const result = PushPermissionPolicy.isUndecided(permission);

      // Then
      expect(result).toBe(true);
    });

    it.each(['GRANTED', 'PROVISIONAL', 'DENIED'] as const)(
      '%s로 이미 답한 권한은 정해진 상태다',
      (status) => {
        // Given
        const permission = createPushPermission({ status });

        // When
        const result = PushPermissionPolicy.isUndecided(permission);

        // Then
        expect(result).toBe(false);
      },
    );
  });

  describe('getDeliveryStatus', () => {
    it.each([
      [
        '앱 설정은 켜져 있어도 기기가 거절했으면 기기에서 막힘',
        { status: 'DENIED', canAskAgain: false },
        true,
        'blocked-by-device',
      ],
      [
        '기기 알림을 허용했으면 서버 설정대로 받는 중',
        { status: 'GRANTED', canAskAgain: true },
        true,
        'receiving',
      ],
      [
        'iOS 임시 허용은 조용히 도착하므로 받는 중',
        { status: 'PROVISIONAL', canAskAgain: true },
        true,
        'receiving',
      ],
      [
        '기기 알림을 아직 묻지 않았으면 거절한 것이 아니라 꺼짐',
        { status: 'NOT_DETERMINED', canAskAgain: true },
        true,
        'off',
      ],
      [
        '앱 설정에서 끈 푸시는 기기 권한과 상관없이 꺼짐',
        { status: 'DENIED', canAskAgain: false },
        false,
        'off',
      ],
    ] as const satisfies ReadonlyArray<readonly [string, PushPermission, boolean, string]>)(
      '%s이다',
      (_case, permission, pushEnabled, expected) => {
        // When
        const status = PushPermissionPolicy.getDeliveryStatus(permission, { pushEnabled });

        // Then
        expect(status).toBe(expected);
      },
    );
  });
});
