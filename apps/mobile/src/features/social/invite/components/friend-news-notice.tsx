import { PUSH_PERMISSION_STEP } from '@src/features/notification/constants/notification.constants';
import { PushPermissionPolicy } from '@src/features/notification/domains/push-permission.model';
import { usePushPermissionAction } from '@src/features/notification/hooks/use-push-permission-action';
import { useGetPushPermissionQueryOptions } from '@src/features/notification/queries/push-permission.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { BellIcon, Button, CheckIcon, HStack, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

const BELL_ICON_SIZE = 22;
const CHECK_ICON_SIZE = 18;

/** 친구 소식을 받으려면 알림이 필요하다는 것을 친구가 생긴 순간에 한 번 알린다. 이미 켰으면 그리지 않는다 */
export function FriendNewsNotice() {
  const { t } = useTranslation('invite');
  const fontScaledSize = useFontScaledSize();
  const { data: permission } = useQuery({
    ...useGetPushPermissionQueryOptions(),
    throwOnError: false,
  });
  const [hasAsked, setHasAsked] = useState(false);
  const { runStep, isPending } = usePushPermissionAction({ source: 'invite_welcome' });
  // 여기서 물어 켰을 때만 켜졌다고 알린다
  const isTurnedOn =
    hasAsked && permission != null && PushPermissionPolicy.isPushDeliverable(permission);
  const canAsk = permission != null && PushPermissionPolicy.canRequestSystemDialog(permission);

  // 권한을 알기 전에는 그리지 않아 잠깐 보였다 사라지지 않게 하고, 시스템 창을 다시 띄울 수 없으면 버튼이 할 일이 없어 숨긴다
  if (!isTurnedOn && !canAsk) {
    return null;
  }

  return (
    <HStack align="center" gap={12} className="rounded-3xl bg-surface py-2.5 pr-3 pl-4">
      <BellIcon
        width={fontScaledSize(BELL_ICON_SIZE)}
        height={fontScaledSize(BELL_ICON_SIZE)}
        colorClassName="text-foreground"
      />
      <Text size="b3" weight="semibold" className="flex-1">
        {isTurnedOn ? t('welcome.notificationOn') : t('welcome.notificationContext')}
      </Text>
      {/* 켠 뒤에도 줄 높이가 그대로다 */}
      <HStack align="center" className={cn('min-h-11', isTurnedOn && 'pr-2')}>
        {isTurnedOn ? (
          <CheckIcon
            width={fontScaledSize(CHECK_ICON_SIZE)}
            height={fontScaledSize(CHECK_ICON_SIZE)}
            colorClassName="text-accent"
          />
        ) : (
          <Button
            size="sm"
            onPress={() => {
              setHasAsked(true);
              runStep(PUSH_PERMISSION_STEP.REQUEST_SYSTEM);
            }}
            isDisabled={isPending}
          >
            {t('welcome.notificationButton')}
          </Button>
        )}
      </HStack>
    </HStack>
  );
}
