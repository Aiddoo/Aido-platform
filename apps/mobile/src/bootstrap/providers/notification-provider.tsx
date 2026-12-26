import { subscribeNotificationsChanged } from '@src/core/events/notifications-changed';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import type {
  NotificationTarget,
  NotificationType,
} from '@src/features/notification/domains/notification.model';
import { useForegroundPushPresentation } from '@src/features/notification/hooks/use-foreground-push-presentation';
import { useForegroundPushSync } from '@src/features/notification/hooks/use-foreground-push-sync';
import { useNotificationBadgeSync } from '@src/features/notification/hooks/use-notification-badge-sync';
import { usePushDeviceSync } from '@src/features/notification/hooks/use-push-device-sync';
import { useRegisterNotificationCategories } from '@src/features/notification/hooks/use-register-notification-categories';
import { useTimezoneChangeNotice } from '@src/features/notification/hooks/use-timezone-change-notice';
import { invalidateNotifications } from '@src/features/notification/queries/notification-cache';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import { useQueryClient } from '@tanstack/react-query';
import { type PropsWithChildren, useEffect, useReducer } from 'react';

import { useVoiceNotePush } from '../hooks/use-voice-note-push';
import { invalidateOnNotificationReceived } from '../query/notification-received-invalidation';

export function NotificationProvider({ children }: PropsWithChildren) {
  const status = useAuthStatus();
  const isAuthenticated = status === 'authenticated';
  const queryClient = useQueryClient();
  const invalidateByType = (type: NotificationType) =>
    invalidateOnNotificationReceived(queryClient, type);
  const accountId = useMyAccountId({ isEnabled: isAuthenticated });
  const { currentTimezone } = useLocalDate();
  const [reportCount, markReported] = useReducer((count: number) => count + 1, 0);
  const voiceNotePush = useVoiceNotePush(accountId);

  useForegroundPushSync({
    authStatus: status,
    invalidateByType,
    onReceived: voiceNotePush.onReceived,
  });
  useEffect(
    () => subscribeNotificationsChanged(() => invalidateNotifications(queryClient)),
    [queryClient],
  );
  useRegisterNotificationCategories();
  usePushDeviceSync({
    authStatus: status,
    deviceTimezone: currentTimezone,
    onReported: markReported,
  });
  useTimezoneChangeNotice({ accountId, reportCount });
  useNotificationBadgeSync({ authStatus: status });

  return (
    <>
      <ForegroundPushPresentation isShownInApp={voiceNotePush.isShownInApp} />
      {children}
    </>
  );
}

/** 지금 경로와 params를 읽어 URL이 바뀔 때마다 다시 그려지므로 Provider와 나눈 null 자식이다 */
function ForegroundPushPresentation({
  isShownInApp,
}: {
  isShownInApp: (target: NotificationTarget) => boolean;
}) {
  useForegroundPushPresentation({ isShownInApp });

  return null;
}
