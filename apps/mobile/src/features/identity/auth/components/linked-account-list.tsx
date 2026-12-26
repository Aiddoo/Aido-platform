import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  AppleIcon,
  Box,
  Button,
  GoogleIcon,
  HStack,
  IconCircle,
  KakaoIcon,
  ListRow,
  NaverIcon,
  SettingsListGroup,
  Text,
  TextSkeleton,
  useConfirmDialog,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { Chip, Skeleton, Spinner } from 'heroui-native';
import type { ReactNode } from 'react';
import { match } from 'ts-pattern';

import { toOAuthProviderSlug } from '../apis/oauth.mapper';
import { LinkedAccountsPolicy } from '../domains/linked-accounts.model';
import { type OAuthProvider } from '../domains/oauth.model';
import {
  useLinkAccountMutationOptions,
  useUnlinkAccountMutationOptions,
} from '../queries/auth.mutations';
import { useGetLinkedAccountsQueryOptions } from '../queries/auth.queries';
import { getOAuthProviderLabelKey } from '../utils/oauth-provider.view-model';

export function LinkedAccountList() {
  const fontScaledSize = useFontScaledSize();

  return (
    <SettingsListGroup>
      <ProviderRow
        provider="KAKAO"
        icon={<KakaoIcon width={fontScaledSize(18)} height={fontScaledSize(18)} />}
        iconClassName="bg-yellow-300"
      />

      <SettingsListGroup.Separator />

      <ProviderRow
        provider="GOOGLE"
        icon={<GoogleIcon width={fontScaledSize(18)} height={fontScaledSize(18)} />}
        iconClassName="bg-white border border-gray-2"
      />

      {process.env.EXPO_OS === 'ios' && (
        <>
          <SettingsListGroup.Separator />

          <ProviderRow
            provider="APPLE"
            icon={
              <AppleIcon
                width={fontScaledSize(18)}
                height={fontScaledSize(18)}
                colorClassName="text-white dark:text-black"
              />
            }
            iconClassName="bg-apple-button dark:bg-apple-button-dark"
          />
        </>
      )}

      <SettingsListGroup.Separator />

      <ProviderRow
        provider="NAVER"
        icon={
          <NaverIcon
            width={fontScaledSize(18)}
            height={fontScaledSize(18)}
            colorClassName="text-white"
          />
        }
        iconClassName="bg-success"
      />
    </SettingsListGroup>
  );
}

function LinkedAccountListLoading() {
  return (
    <SettingsListGroup>
      <ProviderRow.Loading />

      <SettingsListGroup.Separator />

      <ProviderRow.Loading />

      {process.env.EXPO_OS === 'ios' && (
        <>
          <SettingsListGroup.Separator />

          <ProviderRow.Loading />
        </>
      )}

      <SettingsListGroup.Separator />

      <ProviderRow.Loading />
    </SettingsListGroup>
  );
}
LinkedAccountList.Loading = LinkedAccountListLoading;

LinkedAccountList.Error = SettingsListGroup.Error;

interface ProviderRowProps {
  provider: OAuthProvider;
  icon: ReactNode;
  iconClassName: string;
}

function ProviderRow({ provider, icon, iconClassName }: ProviderRowProps) {
  const { t } = useTranslation(['auth', 'common']);
  const { data: linkedAccounts } = useSuspenseQuery(useGetLinkedAccountsQueryOptions());
  const { mutate: link, isPending: isLinking } = useMutation(useLinkAccountMutationOptions());
  const { mutateAsync: unlink, isPending: isUnlinking } = useMutation(
    useUnlinkAccountMutationOptions(),
  );
  const confirmDialog = useConfirmDialog();
  const isLinked = LinkedAccountsPolicy.isProviderLinked(linkedAccounts, provider);
  const isPending = isLinking || isUnlinking;
  const isLastLoginMethod = LinkedAccountsPolicy.isLastLoginMethod(linkedAccounts, provider);

  const requestUnlink = async () => {
    await confirmDialog.openAsync({
      title: t('linkedAccounts.unlinkDialogTitle', {
        provider: t(getOAuthProviderLabelKey(provider)),
      }),
      description: t('linkedAccounts.unlinkDialogMessage'),
      confirmLabel: t('linkedAccounts.unlink'),
      cancelLabel: t('common:actions.cancel'),
      onConfirm: () => unlink({ provider, providerName: t(getOAuthProviderLabelKey(provider)) }),
    });
  };

  return (
    <ListRow
      horizontalPadding="medium"
      verticalPadding="large"
      left={<IconCircle tone="plain" icon={icon} className={cn('size-10', iconClassName)} />}
      contents={
        <VStack gap={2}>
          <Text size="b3" weight="medium">
            {t(getOAuthProviderLabelKey(provider))}
          </Text>
          <Chip
            size="sm"
            variant="soft"
            color={isLinked ? 'accent' : 'default'}
            pointerEvents="none"
            className="mt-0.5 self-start"
          >
            <Text
              size="e2"
              weight="medium"
              className={cn(
                isLinked ? 'text-accent-soft-foreground' : 'text-default-soft-foreground',
              )}
            >
              {isLinked ? t('linkedAccounts.linked') : t('linkedAccounts.notLinked')}
            </Text>
          </Chip>
          {isLastLoginMethod && (
            <Text size="e1" shade={6} lineBreakStrategyIOS="hangul-word">
              {t('linkedAccounts.lastLoginMethod')}
            </Text>
          )}
        </VStack>
      }
      right={match({ isPending, isLinked })
        .with({ isPending: true }, () => (
          <Box className="w-16 items-center">
            <Spinner size="sm" />
          </Box>
        ))
        .with({ isPending: false, isLinked: true }, () => (
          <Button
            size="small"
            display="inline"
            variant="weak"
            onPress={requestUnlink}
            isDisabled={isLastLoginMethod}
            accessibilityHint={isLastLoginMethod ? t('linkedAccounts.lastLoginMethod') : undefined}
          >
            {t('linkedAccounts.unlink')}
          </Button>
        ))
        .with({ isPending: false, isLinked: false }, () => (
          <Button
            size="small"
            display="inline"
            onPress={() =>
              link({
                provider: toOAuthProviderSlug(provider),
                providerName: t(getOAuthProviderLabelKey(provider)),
              })
            }
          >
            {t('linkedAccounts.connect')}
          </Button>
        ))
        .exhaustive()}
    />
  );
}

function ProviderRowLoading() {
  return (
    <HStack align="center" gap={12} className="px-4 py-4">
      <Skeleton className="size-10 rounded-full dark:bg-gray-2" />
      <VStack flex={1} gap={2}>
        <TextSkeleton size="b3" className="w-16" />
        <TextSkeleton size="e2" className="w-12" />
      </VStack>
      <Skeleton className="h-8 w-16 rounded-lg dark:bg-gray-2" />
    </HStack>
  );
}
ProviderRow.Loading = ProviderRowLoading;
