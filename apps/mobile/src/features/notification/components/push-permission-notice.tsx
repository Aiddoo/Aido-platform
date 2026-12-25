import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { getNowInstant } from '@src/shared/date/clock';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { Button, InlineAlert } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';

import { PUSH_PERMISSION_STEP } from '../constants/notification.constants';
import type { PushPermissionPromptSource } from '../constants/notification.events';
import { PushPermissionPolicy } from '../domains/push-permission.model';
import { usePushPermissionAction } from '../hooks/use-push-permission-action';
import { useGetPushPermissionQueryOptions } from '../queries/push-permission.queries';
import { pushNoticeDismissedAtStoredValue } from '../schemas/push-notice-dismissed-at-storage.schema';

const SOURCE: PushPermissionPromptSource = 'feed_card';

interface PushPermissionNoticeProps {
  className?: string;
}

/** 거절한 알림을 다시 켜게 한다. 띄울지는 화면이 `useIsPushPermissionOffered`로 보고, 닫으면 계정마다 14일 동안 숨긴다 */
export function PushPermissionNotice({ className }: PushPermissionNoticeProps) {
  const { t } = useTranslation('notification');
  const accountId = useMyAccountId();
  const { data: permission } = useSuspenseQuery(useGetPushPermissionQueryOptions());
  const [, setDismissedAt] = useStoredValue(pushNoticeDismissedAtStoredValue, accountId);
  const { runStep, isPending } = usePushPermissionAction({ source: SOURCE });
  const { trackEvent } = useTrack();

  const step = PushPermissionPolicy.getDeviceStep(permission);
  const needsSettings = step === PUSH_PERMISSION_STEP.OPEN_SETTINGS;

  const dismiss = () => {
    trackEvent('push_permission_prompt_dismissed', { source: SOURCE, step });
    setDismissedAt(getNowInstant());
  };

  return (
    <InlineAlert
      className={className}
      image={null}
      title={t('permission.card.deniedTitle')}
      description={
        needsSettings
          ? t('permission.card.settingsDescription')
          : t('permission.card.requestDescription')
      }
      action={
        <Button size="sm" variant="secondary" isLoading={isPending} onPress={() => runStep(step)}>
          {needsSettings ? t('permission.card.openSettings') : t('permission.turnOn')}
        </Button>
      }
      onDismiss={dismiss}
      dismissLabel={t('permission.card.dismiss')}
    />
  );
}
