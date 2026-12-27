import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { Trans, useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { Button, InlineAlert, Text, Mascot } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { useOpenMyInvite } from '../hooks/use-open-my-invite';
import { allDoneBannerStoredValue } from '../schemas/all-done-banner-storage.schema';

type InviteEntryBannerProps = Pick<ComponentProps<typeof InlineAlert>, 'className' | 'testID'>;

/** 친구 초대로 보낸다. 띄울지는 화면이 `useIsInviteOffered`로 보고, 닫으면 그날은 다시 띄우지 않는다 */
export function InviteEntryBanner(props: InviteEntryBannerProps) {
  const { t } = useTranslation('invite');
  const accountId = useMyAccountId();
  const todayKey = useTodayKey();
  const [, setDismissedOn] = useStoredValue(allDoneBannerStoredValue, accountId);
  const openMyInvite = useOpenMyInvite();

  return (
    <InlineAlert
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
