import {
  parseWidgetNavigation,
  toWidgetEntry,
} from '@src/features/device/widget/apis/widget-navigation.mapper';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { feedParamsSchema } from '@src/features/planning/todo/schemas/feed-params.schema';
import { useTrack } from '@src/shared/analytics';
import { reportUnexpectedError } from '@src/shared/errors';
import { useLinkingUrl } from '@src/shared/infra/linking/use-linking-url';
import { isAppEntrySegment } from '@src/shared/navigation/app-entry-segment';
import { openEntryHref } from '@src/shared/navigation/open-entry-href';
import { useFocusedRouteParams } from '@src/shared/navigation/use-focused-route-params';
import { usePathname, useSegments } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { useErrorReporter, useIncomingLink } from '../providers/di-context';

/** 위젯 URI가 여는 앱 진입. 위젯이 열 수 없는 URI는 null이다 */
function findWidgetEntry(uri: string | null) {
  const destination = parseWidgetNavigation(uri);
  return destination == null ? null : toWidgetEntry(destination);
}

/** 켜진 앱의 위젯 링크는 Expo Router가 연다. 여기서는 인증 전에 받은 첫 링크만 이어서 열고, 연 횟수를 센다 */
export function useWidgetAppEntry() {
  const status = useAuthStatus();
  const errorReporter = useErrorReporter();
  const incomingLink = useIncomingLink();
  const { trackEvent } = useTrack();
  const segments = useSegments();
  const pathname = usePathname();
  const parameters = feedParamsSchema.parse(useFocusedRouteParams());
  const url = useLinkingUrl();
  const previousUrlRef = useRef(url);
  const [pendingUrl, setPendingUrl] = useState<string | null>(() =>
    findWidgetEntry(url) == null ? null : url,
  );
  const canOpenDestination = status === 'authenticated' && !isAppEntrySegment(segments[0]);

  const trackWidgetOpened = useEffectEvent((uri: string) => {
    const entry = findWidgetEntry(uri);
    if (entry != null) {
      trackEvent('widget_opened', { destination: entry.openedDestination });
    }
  });
  // 들어온 링크마다 센다. 인증 전 링크는 이어서 열 때 센다
  const trackLinkedWidgetOpened = useEffectEvent((uri: string) => {
    if (canOpenDestination) {
      trackWidgetOpened(uri);
    }
  });

  const openPendingUrl = useEffectEvent((destinationUrl: string) => {
    const entry = findWidgetEntry(destinationUrl);
    if (!canOpenDestination || entry == null) {
      return;
    }
    setPendingUrl(null);
    try {
      if (!entry.isShown({ pathname, params: parameters })) {
        openEntryHref(entry.href);
      }
      errorReporter.addBreadcrumb({
        category: 'widget',
        message: 'initial widget destination restored',
      });
      trackWidgetOpened(destinationUrl);
    } catch (error) {
      reportUnexpectedError(errorReporter, error, 'widget', { method: 'useWidgetAppEntry' });
    }
  });

  useEffect(
    () => incomingLink.subscribe((linkUrl) => trackLinkedWidgetOpened(linkUrl)),
    [incomingLink],
  );

  useEffect(() => {
    if (previousUrlRef.current === url) {
      return;
    }
    previousUrlRef.current = url;
    const isOpenedByRouter = status === 'unauthenticated' || canOpenDestination;
    setPendingUrl(isOpenedByRouter || findWidgetEntry(url) == null ? null : url);
  }, [url, status, canOpenDestination]);

  useEffect(() => {
    if (status === 'unauthenticated') {
      // oxlint-disable-next-line react/set-state-in-effect -- 로그아웃하면 대기 중인 위젯 링크를 버린다
      setPendingUrl(null);
      return;
    }
    if (!canOpenDestination || pendingUrl == null) {
      return;
    }

    const frameId = requestAnimationFrame(() => openPendingUrl(pendingUrl));
    return () => cancelAnimationFrame(frameId);
  }, [status, canOpenDestination, pendingUrl]);
}
