import { useTranslation } from '@src/shared/i18n';
import { Text } from '@src/shared/ui';
import type { ComponentProps } from 'react';

type SubscriptionOfflineActionsNoticeProps = Omit<ComponentProps<typeof Text>, 'children'>;

export function SubscriptionOfflineActionsNotice(props: SubscriptionOfflineActionsNoticeProps) {
  const { t } = useTranslation('subscription');

  return (
    <Text size="e2" color="muted" align="center" {...props}>
      {t('offline.actionsDisabled')}
    </Text>
  );
}
