import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import { AppSquareIcon, KeyIcon, NameIcon, SettingsListGroup } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';

import { UserPolicy } from '../domains/user.model';
import { useGetMeQueryOptions } from '../queries/user.queries';

type AccountSettingsListProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

export function AccountSettingsList(props: AccountSettingsListProps) {
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const { t } = useTranslation('settings');
  const { data: user } = useSuspenseQuery(useGetMeQueryOptions());

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={AppSquareIcon} />}
        label={t('titles.profileImage')}
        onPress={() => push('/settings/profile-image')}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={NameIcon} />}
        label={t('titles.editName')}
        value={
          <SettingsListGroup.Value numberOfLines={1} className="max-w-40">
            {user.name}
          </SettingsListGroup.Value>
        }
        onPress={() => push('/settings/edit-name')}
      />
      {UserPolicy.hasCredential(user) && (
        <>
          <SettingsListGroup.Separator />
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={KeyIcon} />}
            label={t('titles.changePassword')}
            onPress={() => push('/settings/change-password')}
          />
        </>
      )}
    </SettingsListGroup>
  );
}

function AccountSettingsListLoading(props: AccountSettingsListProps) {
  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Item.Loading />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item.Loading hasValue />
    </SettingsListGroup>
  );
}
AccountSettingsList.Loading = AccountSettingsListLoading;

AccountSettingsList.Error = SettingsListGroup.Error;
