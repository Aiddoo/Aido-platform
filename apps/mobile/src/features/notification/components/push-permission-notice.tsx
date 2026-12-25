import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { TodoListPolicy } from '@src/features/planning/todo/domains/todo-list.model';
import { useGetTodosByDateQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useTrack, useTrackView } from '@src/shared/analytics';
import { getNowInstant } from '@src/shared/date/clock';
import { toHHmm } from '@src/shared/date/zoned';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { Button, InlineAlert } from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { match } from 'ts-pattern';

import { PUSH_PERMISSION_STEP } from '../constants/notification.constants';
import type { PushPermissionPromptSource } from '../constants/notification.events';
import { isPromptSnoozed, PushPermissionPolicy } from '../domains/push-permission.model';
import { usePushPermissionAction } from '../hooks/use-push-permission-action';
import { useGetPushPermissionQueryOptions } from '../queries/push-permission.queries';
import { pushNoticeDismissedAtStoredValue } from '../schemas/push-notice-dismissed-at-storage.schema';

const SOURCE: PushPermissionPromptSource = 'feed_card';

interface PushPermissionNoticeProps {
  className?: string;
  /** 보일 것이 없을 때 이 자리에 그릴 다음 차례의 안내 */
  fallback?: ReactNode;
}

/** 알림을 거절했고 오늘 알림이 갈 할 일이 남아 있을 때만 보인다. 닫으면 계정마다 14일 동안 숨긴다 */
export function PushPermissionNotice({ className, fallback }: PushPermissionNoticeProps) {
  const todayKey = useTodayKey();
  const [{ data: permission }, { data: preference }, { data: me }, { data: todayTodos }] =
    useSuspenseQueries({
      queries: [
        useGetPushPermissionQueryOptions(),
        useGetPreferenceQueryOptions(),
        useGetMeQueryOptions(),
        useGetTodosByDateQueryOptions({ date: todayKey }),
      ],
    });
  const [noticeDismissedAt, setNoticeDismissedAt] = useStoredValue(
    pushNoticeDismissedAtStoredValue,
    me.id,
  );
  const { timezone } = useDateFormatContext();
  const now = useMinuteNow();
  const { trackEvent } = useTrack();
  const hasUpcomingTimedTodo = TodoListPolicy.hasUpcomingTimedTodo(todayTodos, {
    dateKey: todayKey,
    time: toHHmm(now, timezone),
    timezone,
  });
  const isVisible =
    PushPermissionPolicy.isDenied(permission) &&
    hasUpcomingTimedTodo &&
    !isPromptSnoozed(noticeDismissedAt, now);
  const step = PushPermissionPolicy.getNextStep(permission, preference);

  // 할 일 시각이 지나 숨었다 다음 할 일로 다시 보여도 같은 단계는 한 번만 센다
  useTrackView(
    'push_permission_prompt_shown',
    isVisible ? { key: step, params: { source: SOURCE, step } } : null,
  );

  if (!isVisible) {
    return fallback;
  }

  const dismiss = () => {
    trackEvent('push_permission_prompt_dismissed', { source: SOURCE, step });
    setNoticeDismissedAt(getNowInstant());
  };

  return match(step)
    .with(PUSH_PERMISSION_STEP.REQUEST_SYSTEM, () => (
      <PushPermissionNotice.RequestSystem className={className} onDismiss={dismiss} />
    ))
    .with(PUSH_PERMISSION_STEP.OPEN_SETTINGS, () => (
      <PushPermissionNotice.OpenSettings className={className} onDismiss={dismiss} />
    ))
    .with(
      PUSH_PERMISSION_STEP.ASK,
      PUSH_PERMISSION_STEP.ENABLE_IN_APP,
      PUSH_PERMISSION_STEP.NONE,
      () => null,
    )
    .exhaustive();
}

interface StepNoticeProps {
  className?: string;
  onDismiss: () => void;
}

function PushPermissionNoticeRequestSystem({ className, onDismiss }: StepNoticeProps) {
  const { t } = useTranslation('notification');
  const { runStep, isPending } = usePushPermissionAction({ source: SOURCE });

  return (
    <InlineAlert
      className={className}
      image={null}
      title={t('permission.card.deniedTitle')}
      description={t('permission.card.requestDescription')}
      action={
        <Button
          size="sm"
          variant="secondary"
          isLoading={isPending}
          onPress={() => runStep(PUSH_PERMISSION_STEP.REQUEST_SYSTEM)}
        >
          {t('permission.turnOn')}
        </Button>
      }
      onDismiss={onDismiss}
      dismissLabel={t('permission.card.dismiss')}
    />
  );
}
PushPermissionNotice.RequestSystem = PushPermissionNoticeRequestSystem;

function PushPermissionNoticeOpenSettings({ className, onDismiss }: StepNoticeProps) {
  const { t } = useTranslation('notification');
  const { runStep, isPending } = usePushPermissionAction({ source: SOURCE });

  return (
    <InlineAlert
      className={className}
      image={null}
      title={t('permission.card.deniedTitle')}
      description={t('permission.card.settingsDescription')}
      action={
        <Button
          size="sm"
          variant="secondary"
          isLoading={isPending}
          onPress={() => runStep(PUSH_PERMISSION_STEP.OPEN_SETTINGS)}
        >
          {t('permission.card.openSettings')}
        </Button>
      }
      onDismiss={onDismiss}
      dismissLabel={t('permission.card.dismiss')}
    />
  );
}
PushPermissionNotice.OpenSettings = PushPermissionNoticeOpenSettings;
