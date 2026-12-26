import { fromEpochMs, toEpochMs, toInstant } from '@src/shared/date/instant';

import { createWidgetNavigationCommand } from '../__tests__/widget-navigation.fixtures';
import { WidgetNavigationCommandPolicy } from './widget-navigation-command.model';

/** 위젯을 누른 뒤 5분 안에 앱이 열려야 저장된 목적지로 옮긴다 */
const WIDGET_NAVIGATION_COMMAND_TTL_MS = 5 * 60_000;
const CREATED_AT = toInstant('2026-11-05T00:00:00.000Z');
const afterCreation = (elapsedMs: number) => fromEpochMs(toEpochMs(CREATED_AT) + elapsedMs);

describe('WidgetNavigationCommandPolicy', () => {
  describe('isFresh', () => {
    it('만료 직전 명령만 허용하고 만료 시점과 미래 명령은 거절한다', () => {
      // Given
      const command = createWidgetNavigationCommand({ createdAt: CREATED_AT });

      // When
      const atCreation = WidgetNavigationCommandPolicy.isFresh(command, CREATED_AT);
      const justBeforeExpiry = WidgetNavigationCommandPolicy.isFresh(
        command,
        afterCreation(WIDGET_NAVIGATION_COMMAND_TTL_MS - 1),
      );
      const atExpiry = WidgetNavigationCommandPolicy.isFresh(
        command,
        afterCreation(WIDGET_NAVIGATION_COMMAND_TTL_MS),
      );
      const beforeCreation = WidgetNavigationCommandPolicy.isFresh(command, afterCreation(-1));

      // Then
      expect(atCreation).toBe(true);
      expect(justBeforeExpiry).toBe(true);
      expect(atExpiry).toBe(false);
      expect(beforeCreation).toBe(false);
    });
  });

  describe('isOwnedBy', () => {
    it('계정을 바꾸면 이전 위젯의 명령을 실행하지 않는다', () => {
      // Given
      const command = createWidgetNavigationCommand({ userId: 'original-account' });

      // When
      const sameAccount = WidgetNavigationCommandPolicy.isOwnedBy(command, 'original-account');
      const otherAccount = WidgetNavigationCommandPolicy.isOwnedBy(command, 'other-account');

      // Then
      expect(sameAccount).toBe(true);
      expect(otherAccount).toBe(false);
    });
  });

  describe('getState', () => {
    const command = createWidgetNavigationCommand({
      createdAt: CREATED_AT,
      userId: 'original-account',
    });

    it('만료된 명령은 계정을 몰라도 지울 명령이다', () => {
      // When
      const result = WidgetNavigationCommandPolicy.getState(command, {
        userId: null,
        now: afterCreation(WIDGET_NAVIGATION_COMMAND_TTL_MS),
      });

      // Then
      expect(result).toBe('stale');
    });

    it('살아 있는 명령은 계정을 알 때까지 기다리고 다른 계정이면 지운다', () => {
      // When
      const unknown = WidgetNavigationCommandPolicy.getState(command, {
        userId: null,
        now: CREATED_AT,
      });
      const foreign = WidgetNavigationCommandPolicy.getState(command, {
        userId: 'other-account',
        now: CREATED_AT,
      });
      const valid = WidgetNavigationCommandPolicy.getState(command, {
        userId: 'original-account',
        now: CREATED_AT,
      });

      // Then
      expect(unknown).toBe('ownerUnknown');
      expect(foreign).toBe('foreign');
      expect(valid).toBe('valid');
    });
  });

  describe('isSame', () => {
    it('id·주소·계정·만든 시각이 모두 같으면 같은 명령이다', () => {
      // Given
      const stored = createWidgetNavigationCommand();

      // When
      const result = WidgetNavigationCommandPolicy.isSame(stored, createWidgetNavigationCommand());

      // Then
      expect(result).toBe(true);
    });

    it.each([
      { field: 'id', overrides: { id: 'command-2' } },
      { field: '주소', overrides: { uri: 'aido://feed?date=2026-10-05&action=add-todo' } },
      { field: '계정', overrides: { userId: 'user-2' } },
      { field: '만든 시각', overrides: { createdAt: afterCreation(1) } },
    ])('$field만 달라도 다른 명령이라 지우지 않는다', ({ overrides }) => {
      // Given
      const stored = createWidgetNavigationCommand();

      // When
      const result = WidgetNavigationCommandPolicy.isSame(
        stored,
        createWidgetNavigationCommand(overrides),
      );

      // Then
      expect(result).toBe(false);
    });
  });
});
