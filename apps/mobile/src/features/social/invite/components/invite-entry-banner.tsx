import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useGetTodoSummaryQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { Trans, useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { Button, InlineAlert, Text, Mascot } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';

import { useIsInviteAvailable } from '../hooks/use-is-invite-available';
import { useOpenMyInvite } from '../hooks/use-open-my-invite';
import { allDoneBannerStoredValue } from '../schemas/all-done-banner-storage.schema';

interface InviteEntryBannerProps extends Pick<
  ComponentProps<typeof InlineAlert>,
  'className' | 'testID'
> {
  /** 보일 것이 없을 때 이 자리에 그릴 다음 차례의 안내 */
  fallback?: ReactNode;
}

/** 오늘 할 일을 다 끝낸 순간에 친구 초대를 권한다. 하루에 한 번 닫을 수 있다 */
export function InviteEntryBanner({ className, fallback, ...props }: InviteEntryBannerProps) {
  const { t } = useTranslation('invite');
  const todayKey = useTodayKey();
  const openMyInvite = useOpenMyInvite();
  const isInviteAvailable = useIsInviteAvailable();
  const userId = useMyAccountId();
  const { data: summary, isLoading } = useQuery(
    useGetTodoSummaryQueryOptions({ date: todayKey, userId }),
  );
  // 닫은 날은 저장소가 원본이다. 저장 값을 구독해 다른 화면에서 닫아도 따라간다
  const [dismissedOn, setDismissedOn] = useStoredValue(allDoneBannerStoredValue, userId);

  if (!isInviteAvailable || userId == null || dismissedOn === todayKey) {
    return fallback;
  }
  if (isLoading) {
    return null;
  }
  if (summary?.isComplete !== true) {
    return fallback;
  }

  return (
    <InlineAlert
      className={className}
      image={<Mascot pose="seated" className="h-16" />}
      title={
        <Trans
          t={t}
          i18nKey="entry.allDoneTitle"
          components={{ highlight: <Text size="b3" weight="bold" color="accent" /> }}
        />
      }
      description={t('entry.allDoneDescription')}
      action={
        <Button size="sm" onPress={() => openMyInvite('all_done_banner')}>
          {t('entry.inviteFriends')}
        </Button>
      }
      onDismiss={() => setDismissedOn(todayKey)}
      dismissLabel={t('entry.allDoneDismiss')}
      {...props}
    />
  );
}
