import { MINUTE_MS } from '@src/shared/constants/time-units';
import { diffMs, type Instant, instantSchema } from '@src/shared/date/instant';
import { z } from 'zod';

/** 위젯을 누른 뒤 앱이 이 시간 안에 열려야 저장된 목적지로 옮긴다 */
const WIDGET_NAVIGATION_COMMAND_TTL_MS = 5 * MINUTE_MS;

/** 열 수 있는 URI인지는 저장 모양(`widgetNavigationCommandStorageSchema`)이 본다 */
export const widgetNavigationCommandSchema = z.object({
  id: z.string().min(1),
  uri: z.string(),
  userId: z.string().min(1),
  createdAt: instantSchema,
});
export type WidgetNavigationCommand = z.infer<typeof widgetNavigationCommandSchema>;

/** 만료를 먼저 보고(계정을 몰라도 지운다), 계정을 모르면 기다리고, 다른 계정의 명령이면 지운다 */
type WidgetCommandState = 'stale' | 'ownerUnknown' | 'foreign' | 'valid';

export const WidgetNavigationCommandPolicy = {
  isFresh(command: WidgetNavigationCommand, now: Instant): boolean {
    const elapsedMs = diffMs(now, command.createdAt);
    return 0 <= elapsedMs && elapsedMs < WIDGET_NAVIGATION_COMMAND_TTL_MS;
  },

  isOwnedBy(command: WidgetNavigationCommand, userId: string): boolean {
    return command.userId === userId;
  },

  isSame(first: WidgetNavigationCommand, second: WidgetNavigationCommand): boolean {
    return (
      first.id === second.id &&
      first.uri === second.uri &&
      first.userId === second.userId &&
      first.createdAt === second.createdAt
    );
  },

  getState(
    command: WidgetNavigationCommand,
    { userId, now }: { userId: string | null; now: Instant },
  ): WidgetCommandState {
    if (!this.isFresh(command, now)) {
      return 'stale';
    }
    if (userId == null) {
      return 'ownerUnknown';
    }
    return this.isOwnedBy(command, userId) ? 'valid' : 'foreign';
  },
};
