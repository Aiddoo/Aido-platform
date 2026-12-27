import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  CheckIcon,
  CopyIcon,
  HStack,
  SettingsListGroup,
  Text,
  TextSkeleton,
  useConfirmBottomSheet,
} from '@src/shared/ui';
import { useMutation, useSuspenseQueries } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';

import { useCopiedFeedback } from '../hooks/use-copied-feedback';
import { useCreateInviteShareContent } from '../hooks/use-create-invite-share-content';
import {
  useRotateInviteCodeMutationOptions,
  useShareInviteMutationOptions,
} from '../queries/invite.mutations';
import { useGetInviteQueryOptions } from '../queries/invite.queries';

const COPY_ICON_SIZE = 16;

/** 링크를 못 여는 친구에게 불러 줄 코드. 길게 눌러 고르거나 옆 버튼으로 복사한다 */
export function MyInviteCode() {
  const { t } = useTranslation(['invite', 'common']);
  const fontScaledSize = useFontScaledSize();
  const createInviteShareContent = useCreateInviteShareContent();
  const [{ data: invite }, { data: me }] = useSuspenseQueries({
    queries: [useGetInviteQueryOptions(), useGetMeQueryOptions()],
  });
  const share = useMutation(useShareInviteMutationOptions());
  const [isCopied, showCopied] = useCopiedFeedback();
  const rotate = useMutation(useRotateInviteCodeMutationOptions());
  const confirmBottomSheet = useConfirmBottomSheet();
  const iconSize = fontScaledSize(COPY_ICON_SIZE);

  const confirmRotate = async () => {
    await confirmBottomSheet.openAsync({
      title: t('myInvite.rotate.title'),
      description: t('myInvite.rotate.description'),
      cancelLabel: t('common:actions.cancel'),
      confirmLabel: t('myInvite.rotate.confirm'),
      onConfirm: () => rotate.mutateAsync(),
    });
  };

  return (
    <SettingsListGroup label={t('myInvite.codeLabel')}>
      <HStack align="center" justify="between" gap={12} className="px-4 pb-2.5">
        {/* 영어·큰 글자에서도 복사 버튼을 밀어내지 않게 줄이고, 그래도 넘치면 글자를 작게 맞춘다 */}
        <Text
          size="t2"
          weight="bold"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          className="shrink tracking-[3px] tabular-nums"
          selectable
          testID="my-invite-code"
        >
          {invite.code}
        </Text>

        <Button
          className="shrink-0"
          size="md"
          variant="tertiary"
          accessibilityLabel={t('myInvite.copyCode')}
          isDisabled={share.isPending}
          onPress={() =>
            share.mutate(
              { channel: 'copy_code', content: createInviteShareContent(invite, me.name) },
              { onSuccess: showCopied },
            )
          }
        >
          {isCopied ? (
            <CheckIcon width={iconSize} height={iconSize} colorClassName="text-accent" />
          ) : (
            <CopyIcon width={iconSize} height={iconSize} colorClassName="text-foreground" />
          )}
          <Button.Label>{t('myInvite.copy')}</Button.Label>
        </Button>
      </HStack>

      <SettingsListGroup.Separator />

      <SettingsListGroup.Item
        testID="my-invite-rotate"
        label={t('myInvite.rotate.button')}
        isDisabled={rotate.isPending}
        onPress={confirmRotate}
      />
    </SettingsListGroup>
  );
}

function MyInviteCodeLoading() {
  const { t } = useTranslation('invite');

  return (
    <SettingsListGroup label={t('myInvite.codeLabel')} accessibilityState={{ busy: true }}>
      <HStack align="center" justify="between" className="px-4 pb-2.5">
        <TextSkeleton size="t2" className="w-32" />
        <Skeleton className="h-11 w-20 rounded-field" />
      </HStack>

      <SettingsListGroup.Separator />

      <SettingsListGroup.Item.Loading />
    </SettingsListGroup>
  );
}
MyInviteCode.Loading = MyInviteCodeLoading;
