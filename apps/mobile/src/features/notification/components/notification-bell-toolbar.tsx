import BellUnreadIcon from '@assets/toolbar-icons/bell-unread.png';
import BellIcon from '@assets/toolbar-icons/bell.png';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { useQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { match } from 'ts-pattern';

import { useGetUnreadCountQueryOptions } from '../queries/notification.queries';

// 읽지 않은 알림은 종을 채우고 흰 헤더에서는 강조색으로 칠한다. 채운 기호에 점 자리가 뚫려 있어 같은 색이어도 점이 보인다
const BELL_ICON = process.env.EXPO_OS === 'ios' ? 'bell' : BellIcon;
const UNREAD_BELL_ICON = process.env.EXPO_OS === 'ios' ? 'bell.badge.fill' : BellUnreadIcon;

interface NotificationBellToolbarProps {
  /** 종 왼쪽에 둘 그 화면의 `Stack.Toolbar` 조각. 오른쪽 툴바는 화면마다 하나라 함께 넣는다 */
  children?: ReactNode;
  /** 색 바탕 위 헤더면 켠다. 강조색과 오류색이 바탕에 묻혀 흰색 하나로 그린다 */
  isOnColor?: boolean;
}

/** Stack 화면의 오른쪽 네이티브 헤더 버튼. 화면 컴포넌트 안에서 렌더해 그 화면 헤더에 붙인다. */
export function NotificationBellToolbar({
  children,
  isOnColor = false,
}: NotificationBellToolbarProps) {
  const router = useRouter();
  const navigate = useNavigationTap(router.navigate);
  const { t } = useTranslation('notification');
  const errorTint = useResolvedColor('text-danger');
  const unreadTint = useResolvedColor('text-accent');
  const onColorTint = useResolvedColor('text-on-sky');
  /** 하늘·주황 위 헤더 버튼의 둥근 유리 면. iOS는 네이티브 유리 버튼이 그린다 */
  const containerColor = useResolvedColor('text-on-sky/16');
  const {
    data: unreadCount,
    isPending,
    isLoadingError,
    refetch,
  } = useQuery(useGetUnreadCountQueryOptions());
  const hasUnread = unreadCount != null && unreadCount > 0;
  const { tintColor, accessibilityLabel } = match({ isLoadingError, hasUnread })
    .with({ isLoadingError: true }, () => ({
      tintColor: errorTint,
      accessibilityLabel: t('bell.retryLabel'),
    }))
    .with({ hasUnread: true }, () => ({
      tintColor: unreadTint,
      accessibilityLabel: t('bell.unreadLabel'),
    }))
    .otherwise(() => ({ tintColor: undefined, accessibilityLabel: t('titles.notifications') }));

  return (
    <Stack.Toolbar placement="right" buttonContainerColor={isOnColor ? containerColor : undefined}>
      {children}
      <Stack.Toolbar.Button
        icon={hasUnread ? UNREAD_BELL_ICON : BELL_ICON}
        accessibilityLabel={accessibilityLabel}
        disabled={isPending}
        tintColor={isOnColor ? onColorTint : tintColor}
        onPress={isLoadingError ? () => refetch() : () => navigate('/notifications')}
      />
    </Stack.Toolbar>
  );
}
