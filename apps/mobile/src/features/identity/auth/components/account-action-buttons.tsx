import { UserPolicy } from '@src/features/identity/user/domains/user.model';
import { useMyPageMenuNavigate } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { getNowInstant } from '@src/shared/date/clock';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  HStack,
  TextButton,
  TextSkeleton,
  useConfirmBottomSheet,
  SettingsListGroup,
} from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { compact } from 'es-toolkit';
import { Separator } from 'heroui-native';
import type { ComponentProps } from 'react';

import { useFormatLastRestorableDate } from '../hooks/use-format-last-restorable-date';
import { useVoiceNoteRemovalNotice } from '../hooks/use-voice-note-removal-notice';
import {
  useDeleteAccountMutationOptions,
  useLogoutMutationOptions,
} from '../queries/auth.mutations';

type AccountActionButtonsProps = Omit<ComponentProps<typeof HStack>, 'children'>;

export function AccountActionButtons(props: AccountActionButtonsProps) {
  const navigate = useMyPageMenuNavigate();
  const { t } = useTranslation(['user', 'common']);
  const { data: user } = useSuspenseQuery(useGetMeQueryOptions());
  const logout = useMutation(useLogoutMutationOptions());
  const deleteAccount = useMutation(useDeleteAccountMutationOptions());
  const formatLastRestorableDate = useFormatLastRestorableDate();
  const getVoiceNoteRemovalNotice = useVoiceNoteRemovalNotice();
  const confirmBottomSheet = useConfirmBottomSheet();
  const isPending = logout.isPending || deleteAccount.isPending;

  const handleLogoutPress = async () => {
    const description = getVoiceNoteRemovalNotice(user.id);
    const isConfirmed = await confirmBottomSheet.openAsync({
      title: t('logout.confirmTitle'),
      ...(description != null && { description }),
      cancelLabel: t('common:actions.cancel'),
      confirmLabel: t('logout.action'),
    });
    if (isConfirmed) {
      logout.mutate();
    }
  };

  const handleWithdrawPress = async () => {
    if (UserPolicy.hasCredential(user)) {
      navigate('/settings/delete-account');
      return;
    }

    await confirmBottomSheet.openAsync({
      title: t('withdraw.confirmTitle'),
      description: compact([
        t('withdraw.confirmDescription', { date: formatLastRestorableDate(getNowInstant()) }),
        getVoiceNoteRemovalNotice(user.id),
      ]).join('\n'),
      cancelLabel: t('common:actions.cancel'),
      confirmLabel: t('withdraw.confirmAction'),
      confirmVariant: 'danger',
      onConfirm: () => deleteAccount.mutateAsync({}),
    });
  };

  return (
    <HStack justify="center" align="center" gap={8} {...props}>
      <TextButton onPress={handleLogoutPress} isDisabled={isPending}>
        {t('logout.action')}
      </TextButton>
      <Separator orientation="vertical" className="h-3 bg-muted" />
      <TextButton onPress={handleWithdrawPress} isDisabled={isPending}>
        {t('withdraw.action')}
      </TextButton>
    </HStack>
  );
}

function AccountActionButtonsLoading() {
  return (
    <Box accessibilityState={{ busy: true }} className="items-center">
      <TextSkeleton size="b3" className="w-40" />
    </Box>
  );
}
AccountActionButtons.Loading = AccountActionButtonsLoading;

AccountActionButtons.Error = SettingsListGroup.Error;
