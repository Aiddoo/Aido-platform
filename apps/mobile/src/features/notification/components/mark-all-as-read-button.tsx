import { useTranslation } from '@src/shared/i18n';
import { HStack, Text, TextButton } from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';

import { useMarkAllAsReadMutationOptions } from '../queries/notification.mutations';
import { useGetUnreadCountQueryOptions } from '../queries/notification.queries';

/** 안 읽은 수와 모두 읽음. 벨과 같은 수를 읽고, 0이면 없다 */
export function MarkAllAsReadButton() {
  const { t } = useTranslation('notification');
  const { data: unreadCount } = useSuspenseQuery(useGetUnreadCountQueryOptions());
  const markAllAsRead = useMutation(useMarkAllAsReadMutationOptions());

  if (unreadCount <= 0) {
    return null;
  }

  return (
    <HStack align="center" gap={10}>
      <Text
        size="b4"
        color="muted"
        accessibilityLabel={t('list.unreadCountLabel', { count: unreadCount })}
      >
        {t('list.unreadCount', { count: unreadCount })}
      </Text>
      <TextButton
        size="sm"
        onPress={() => markAllAsRead.mutate()}
        isDisabled={markAllAsRead.isPending}
      >
        {t('list.markAllRead')}
      </TextButton>
    </HStack>
  );
}
