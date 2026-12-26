import { NOTIFICATION_CATEGORY } from '@aido/api/vocabulary';
import { NotificationList } from '@src/features/notification/components/notification-list';
import { SentNudgeList } from '@src/features/notification/components/sent-nudge-list';
import { useIsNudgeDirectionSelectable } from '@src/features/notification/hooks/use-is-nudge-direction-selectable';
import {
  useNotificationCategory,
  useNotificationDirection,
} from '@src/features/notification/hooks/use-notification-params';
import {
  notificationCategoryViewSchema,
  notificationDirectionViewSchema,
} from '@src/features/notification/schemas/notification-params.schema';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  PillTabList,
  PillTabTrigger,
  QueryErrorBoundary,
  ReadableContent,
  StyledSafeAreaView,
  TabLabel,
  ViewTabs,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Tabs } from 'heroui-native';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

export default function NotificationsScreen() {
  const { t } = useTranslation('notification');

  const [category, setCategory] = useNotificationCategory();
  const [direction, setDirection] = useNotificationDirection();
  const isDirectionSelectable = useIsNudgeDirectionSelectable(category);
  // 나눠 볼 수 없는 분류에서는 주소에 sent가 남아 있어도 받은 알림을 보인다
  const visibleDirection = isDirectionSelectable ? direction : 'received';

  return (
    <StyledSafeAreaView
      className="flex-1 bg-background"
      edges={['left', 'right']}
      testID="notification-inbox"
    >
      <Stack.Screen options={{ title: t('titles.notifications') }} />

      <ReadableContent flex={1}>
        <ViewTabs
          schema={notificationCategoryViewSchema}
          value={category}
          onValueChange={setCategory}
          className="flex-1 pt-2"
        >
          <PillTabList>
            <PillTabTrigger value={NOTIFICATION_CATEGORY.ALL}>{t('categories.all')}</PillTabTrigger>
            <PillTabTrigger value={NOTIFICATION_CATEGORY.NOTICE}>
              {t('categories.notice')}
            </PillTabTrigger>
            <PillTabTrigger value={NOTIFICATION_CATEGORY.TODO}>
              {t('categories.todo')}
            </PillTabTrigger>
            <PillTabTrigger value={NOTIFICATION_CATEGORY.SOCIAL}>
              {t('categories.social')}
            </PillTabTrigger>
          </PillTabList>

          {/* 콕 상호작용을 쓰는 사용자에게만 보이는 줄이라 응답 전에는 자리를 잡지 않는다. 자리를 잡으면 대부분의 사용자에게서 나타났다 사라진다 */}
          {isDirectionSelectable && (
            <Box className="px-4 pt-3 pb-1">
              <ViewTabs
                schema={notificationDirectionViewSchema}
                value={direction}
                onValueChange={setDirection}
              >
                <Tabs.List>
                  <Tabs.Indicator />
                  <Tabs.Trigger value="received">
                    <TabLabel>{t('directions.received')}</TabLabel>
                  </Tabs.Trigger>
                  <Tabs.Trigger value="sent">
                    <TabLabel>{t('directions.sent')}</TabLabel>
                  </Tabs.Trigger>
                </Tabs.List>
              </ViewTabs>
            </Box>
          )}

          {match(visibleDirection)
            .with('received', () => (
              <Tabs.Content value={category} className="flex-1">
                <QueryErrorBoundary resetKeys={[category]} fallback={NotificationList.Error}>
                  <Suspense fallback={<NotificationList.Loading />}>
                    <NotificationList />
                  </Suspense>
                </QueryErrorBoundary>
              </Tabs.Content>
            ))
            .with('sent', () => (
              <Tabs.Content value={category} className="flex-1">
                <QueryErrorBoundary fallback={SentNudgeList.Error}>
                  <Suspense fallback={<SentNudgeList.Loading />}>
                    <SentNudgeList />
                  </Suspense>
                </QueryErrorBoundary>
              </Tabs.Content>
            ))
            .exhaustive()}
        </ViewTabs>
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
