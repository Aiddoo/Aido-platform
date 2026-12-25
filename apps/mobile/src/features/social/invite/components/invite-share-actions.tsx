import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  Box,
  Button,
  CheckIcon,
  CopyIcon,
  HStack,
  KakaoIcon,
  ShareIcon,
  Text,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useSuspenseQueries } from '@tanstack/react-query';
import { debounce, noop } from 'es-toolkit';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';

import { useCreateInviteShareContent } from '../hooks/use-create-invite-share-content';
import { useShareInviteMutationOptions } from '../queries/invite.mutations';
import { useGetInviteQueryOptions } from '../queries/invite.queries';
import type { InviteShareChannel } from '../services/invite-share.service';

const COPIED_FEEDBACK_MS = 1500;

export function InviteShareActions() {
  const [{ data: myInvite }, { data: me }] = useSuspenseQueries({
    queries: [useGetInviteQueryOptions(), useGetMeQueryOptions()],
  });
  const share = useMutation(useShareInviteMutationOptions());
  const [isCopied, showCopied] = useCopiedFeedback();
  const createInviteShareContent = useCreateInviteShareContent();

  const handleShare = (channel: InviteShareChannel) =>
    share.mutate(
      { channel, content: createInviteShareContent(myInvite, me.name) },
      {
        onSuccess: ({ outcome }) => {
          if (outcome === 'copied') {
            showCopied();
          }
        },
      },
    );

  return (
    <InviteShareButtons isDisabled={share.isPending} isCopied={isCopied} onShare={handleShare} />
  );
}

/** 요약을 불러오는 동안 같은 자리에 비활성 버튼을 둔다 */
function InviteShareActionsLoading() {
  return <InviteShareButtons isDisabled isCopied={false} onShare={noop} />;
}
InviteShareActions.Loading = InviteShareActionsLoading;

/** 초대가 꺼져 있으면 버튼 자리만 비활성으로 남긴다. 안내는 링크 카드가 한다 */
function InviteShareActionsUnavailable() {
  return <InviteShareButtons isDisabled isCopied={false} onShare={noop} />;
}
InviteShareActions.Unavailable = InviteShareActionsUnavailable;

interface InviteShareButtonsProps {
  isDisabled: boolean;
  isCopied: boolean;
  onShare: (channel: InviteShareChannel) => void;
}

function InviteShareButtons({ isDisabled, isCopied, onShare }: InviteShareButtonsProps) {
  const { t } = useTranslation('invite');
  const fontScaledSize = useFontScaledSize();

  return (
    <VStack gap={10}>
      <Button
        testID="invite-share-kakao"
        className="h-[54px] bg-kakao"
        isDisabled={isDisabled}
        onPress={() => onShare('kakao')}
      >
        <HStack align="center" gap={8}>
          <KakaoIcon width={fontScaledSize(20)} height={fontScaledSize(20)} />
          <Text size="b2" weight="bold" shade={9} className="dark:text-gray-1">
            {t('share.kakao')}
          </Text>
        </HStack>
      </Button>

      <SecondaryShareActions
        copyLink={
          <InviteSecondaryShareButton
            icon={
              isCopied ? (
                <CheckIcon
                  width={fontScaledSize(18)}
                  height={fontScaledSize(18)}
                  colorClassName="text-main"
                />
              ) : (
                <CopyIcon
                  width={fontScaledSize(18)}
                  height={fontScaledSize(18)}
                  colorClassName="text-gray-8"
                />
              )
            }
            testID="invite-share-copy-link"
            label={t('share.copyLink')}
            isDisabled={isDisabled}
            onPress={() => onShare('copy_link')}
          />
        }
        system={
          <InviteSecondaryShareButton
            icon={
              <ShareIcon
                width={fontScaledSize(18)}
                height={fontScaledSize(18)}
                colorClassName="text-gray-8"
              />
            }
            testID="invite-share-system"
            label={t('share.system')}
            isDisabled={isDisabled}
            onPress={() => onShare('system')}
          />
        }
      />
    </VStack>
  );
}

/** 가장 큰 글자 크기에서는 반폭 두 버튼에 라벨이 들어가지 않아 전체 폭으로 세로로 쌓는다 */
function SecondaryShareActions({ copyLink, system }: { copyLink: ReactNode; system: ReactNode }) {
  const { fontScale } = useFontScale();

  if (fontScale === 'xlarge') {
    return (
      <VStack gap={10}>
        {copyLink}
        {system}
      </VStack>
    );
  }

  // Grid의 GridItem은 50% 폭이라 columnGap을 더하면 한 줄을 넘쳐 두 번째 버튼이 다음 줄로 내려간다
  return (
    <HStack gap={10}>
      <Box className="flex-1">{copyLink}</Box>
      <Box className="flex-1">{system}</Box>
    </HStack>
  );
}

interface InviteSecondaryShareButtonProps extends Omit<
  ComponentProps<typeof Button>,
  'children' | 'variant' | 'color'
> {
  icon: ReactNode;
  label: string;
}

function InviteSecondaryShareButton({
  icon,
  label,
  className,
  ...props
}: InviteSecondaryShareButtonProps) {
  return (
    <Button variant="weak" color="dark" className={cn('h-[50px] bg-gray-2', className)} {...props}>
      <HStack align="center" gap={6}>
        {icon}
        <Text size="b3" weight="semibold" shade={9}>
          {label}
        </Text>
      </HStack>
    </Button>
  );
}

/** 복사 버튼 아이콘을 잠깐 체크로 바꾼다. 다시 누르면 시간을 새로 센다 */
function useCopiedFeedback() {
  const [isCopied, setIsCopied] = useState(false);
  const [hideCopied] = useState(() => debounce(() => setIsCopied(false), COPIED_FEEDBACK_MS));

  useEffect(() => () => hideCopied.cancel(), [hideCopied]);

  const showCopied = () => {
    setIsCopied(true);
    hideCopied();
  };

  return [isCopied, showCopied] as const;
}
