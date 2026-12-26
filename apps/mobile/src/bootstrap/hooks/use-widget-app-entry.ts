import {
  parseWidgetNavigation,
  toWidgetEntry,
} from '@src/features/device/widget/apis/widget-navigation.mapper';
import {
  type WidgetNavigationCommand,
  WidgetNavigationCommandPolicy,
} from '@src/features/device/widget/domains/widget-navigation-command.model';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { feedParamsSchema } from '@src/features/planning/todo/schemas/feed-params.schema';
import { useTrack } from '@src/shared/analytics';
import { getNowInstant } from '@src/shared/date/clock';
import { reportUnexpectedError } from '@src/shared/errors';
import { useLinkingUrl } from '@src/shared/infra/linking/use-linking-url';
import { openEntryHref } from '@src/shared/navigation/open-entry-href';
import { useFocusedRouteParams } from '@src/shared/navigation/use-focused-route-params';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useSegments } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';

import {
  useErrorReporter,
  useIncomingLink,
  useWidgetNavigationRepository,
} from '../providers/di-context';

/** 위젯 URI가 여는 앱 진입. 위젯이 열 수 없는 URI는 null이다 */
function findWidgetEntry(uri: string | null) {
  const destination = parseWidgetNavigation(uri);
  return destination == null ? null : toWidgetEntry(destination);
}

export function useWidgetAppEntry() {
  const status = useAuthStatus();
  const errorReporter = useErrorReporter();
  const widgetNavigationRepository = useWidgetNavigationRepository();
  const incomingLink = useIncomingLink();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();
  const accountId = useMyAccountId({ isEnabled: status === 'authenticated' });
  const segments = useSegments();
  const pathname = usePathname();
  const parameters = feedParamsSchema.parse(useFocusedRouteParams());
  const url = useLinkingUrl();
  const pendingCommand = useSyncExternalStore(
    widgetNavigationRepository.subscribe,
    widgetNavigationRepository.findPendingCommand,
    () => null,
  );
  const previousUrlRef = useRef(url);
  const [pendingInitialUrl, setPendingInitialUrl] = useState<string | null>(() =>
    findWidgetEntry(url) == null ? null : url,
  );
  const isAuthenticatedRouteMounted = segments[0] === '(app)';

  const trackWidgetOpened = useEffectEvent((uri: string) => {
    const entry = findWidgetEntry(uri);
    if (entry != null) {
      trackEvent('widget_opened', { destination: entry.openedDestination });
    }
  });
  // 켜진 앱의 위젯 링크는 Expo Router가 직접 열어 들어온 링크마다 센다. 인증 전 링크는 복원할 때 센다
  const trackLinkedWidgetOpened = useEffectEvent((uri: string) => {
    if (status === 'authenticated' && isAuthenticatedRouteMounted) {
      trackWidgetOpened(uri);
    }
  });

  const restoreDestination = useEffectEvent(
    (command: WidgetNavigationCommand | null, destinationUrl: string) => {
      if (status !== 'authenticated' || !isAuthenticatedRouteMounted) {
        return;
      }
      const currentCommand = widgetNavigationRepository.findPendingCommand();
      const isCommandCurrent =
        command == null
          ? currentCommand == null
          : currentCommand != null && WidgetNavigationCommandPolicy.isSame(command, currentCommand);
      if (!isCommandCurrent) {
        return;
      }
      if (command != null) {
        const commandState = WidgetNavigationCommandPolicy.getState(command, {
          userId: getCachedMe(queryClient)?.id ?? null,
          now: getNowInstant(),
        });
        if (commandState === 'ownerUnknown') {
          return;
        }
        if (commandState !== 'valid') {
          setPendingInitialUrl(null);
          widgetNavigationRepository.clearIfCurrent(command);
          return;
        }
      }

      const entry = findWidgetEntry(destinationUrl);
      if (entry == null) {
        return;
      }
      setPendingInitialUrl(null);
      try {
        // 앱이 켜진 채 시트·상세 위에서 눌러도 OS 링크처럼 열어 탭 묶음이 두 겹 쌓이지 않는다
        if (!entry.isShown({ pathname, params: parameters })) {
          openEntryHref(entry.href);
        }
        if (command == null) {
          widgetNavigationRepository.removeCorrupted();
        } else {
          widgetNavigationRepository.clearIfCurrent(command);
        }
        errorReporter.addBreadcrumb({
          category: 'widget',
          message: 'initial widget destination restored',
        });
        trackWidgetOpened(destinationUrl);
      } catch (error) {
        reportUnexpectedError(errorReporter, error, 'widget', { method: 'useWidgetAppEntry' });
      }
    },
  );

  useEffect(
    () => incomingLink.subscribe((linkUrl) => trackLinkedWidgetOpened(linkUrl)),
    [incomingLink],
  );

  useEffect(() => {
    if (previousUrlRef.current === url) {
      return;
    }
    previousUrlRef.current = url;
    if (
      status === 'unauthenticated' ||
      (status === 'authenticated' && isAuthenticatedRouteMounted)
    ) {
      // oxlint-disable-next-line react/set-state-in-effect -- 들어온 링크와 인증 상태가 바뀔 때 대기 중인 위젯 링크를 맞춘다
      setPendingInitialUrl(null);
      return;
    }
    setPendingInitialUrl(findWidgetEntry(url) == null ? null : url);
  }, [url, status, isAuthenticatedRouteMounted]);

  useEffect(() => {
    if (status === 'unauthenticated') {
      // oxlint-disable-next-line react/set-state-in-effect -- 로그아웃하면 대기 중인 위젯 링크를 버린다
      setPendingInitialUrl(null);
      if (pendingCommand == null) {
        widgetNavigationRepository.removeCorrupted();
      } else {
        widgetNavigationRepository.clearIfCurrent(pendingCommand);
      }
      return;
    }

    const commandState =
      pendingCommand == null
        ? null
        : WidgetNavigationCommandPolicy.getState(pendingCommand, {
            userId: accountId,
            now: getNowInstant(),
          });
    if (pendingCommand != null && commandState === 'stale') {
      setPendingInitialUrl(null);
      widgetNavigationRepository.clearIfCurrent(pendingCommand);
      return;
    }
    if (status !== 'authenticated' || !isAuthenticatedRouteMounted) {
      return;
    }
    if (commandState === 'ownerUnknown') {
      return;
    }
    if (pendingCommand != null && commandState === 'foreign') {
      setPendingInitialUrl(null);
      widgetNavigationRepository.clearIfCurrent(pendingCommand);
      return;
    }

    const destinationUrl = pendingCommand?.uri ?? pendingInitialUrl;
    if (destinationUrl == null || findWidgetEntry(destinationUrl) == null) {
      widgetNavigationRepository.removeCorrupted();
      return;
    }

    const frameId = requestAnimationFrame(() => restoreDestination(pendingCommand, destinationUrl));
    return () => cancelAnimationFrame(frameId);
  }, [
    status,
    isAuthenticatedRouteMounted,
    pendingInitialUrl,
    pendingCommand,
    accountId,
    widgetNavigationRepository,
  ]);
}
