import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import type { PushPermissionPromptSource } from '@src/shared/analytics/schemas/notification-analytics-payload.schema';
import { SettingsListGroup } from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { PUSH_PERMISSION_STEP } from '../constants/notification.constants';
import { PushPermissionPolicy } from '../domains/push-permission.model';
import { usePushPermissionAction } from '../hooks/use-push-permission-action';
import { useGetPushPermissionQueryOptions } from '../queries/push-permission.queries';

interface PushPermissionToggleProps extends Omit<
  ComponentProps<typeof SettingsListGroup.Toggle>,
  'isSelected' | 'onSelectedChange' | 'description'
> {
  source: PushPermissionPromptSource;
  /** 받을 수 있을 때와 아직 못 받을 때의 설명. 토글이 어느 쪽인지 정한다 */
  descriptions: Record<'on' | 'off', string>;
}

/** 끄기는 알림 설정 한 곳에서만 해서, 받을 수 있으면 켜진 채 잠긴다 */
export function PushPermissionToggle({
  source,
  descriptions,
  isDisabled,
  ...props
}: PushPermissionToggleProps) {
  const [{ data: permission }, { data: preference }] = useSuspenseQueries({
    queries: [useGetPushPermissionQueryOptions(), useGetPreferenceQueryOptions()],
  });
  const nextStep = PushPermissionPolicy.getNextStep(permission, {
    pushEnabled: preference.pushEnabled,
  });
  const { runStep, isPending } = usePushPermissionAction({ source });
  const isReceivable = nextStep === PUSH_PERMISSION_STEP.NONE;

  return (
    <SettingsListGroup.Toggle
      description={isReceivable ? descriptions.on : descriptions.off}
      isSelected={isReceivable}
      isDisabled={isDisabled === true || isReceivable || isPending}
      onSelectedChange={() => runStep(nextStep)}
      {...props}
    />
  );
}
