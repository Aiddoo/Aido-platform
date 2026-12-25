import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { Button, CheckIcon, CopyIcon, HStack, KakaoIcon, ShareIcon, VStack } from '@src/shared/ui';
import { useMutation, useSuspenseQueries } from '@tanstack/react-query';
import { debounce, noop } from 'es-toolkit';
import { useEffect, useState } from 'react';

import { useCreateInviteShareContent } from '../hooks/use-create-invite-share-content';
import { useShareInviteMutationOptions } from '../queries/invite.mutations';
import { useGetInviteQueryOptions } from '../queries/invite.queries';
import type { InviteShareChannel } from '../services/invite-share.service';

const COPIED_FEEDBACK_MS = 1500;
const KAKAO_ICON_SIZE = 20;
const SHARE_ICON_SIZE = 18;
const HALF_BUTTON_CLASS_NAME = 'min-w-36 flex-1';

/** 초대 링크를 보내는 버튼 묶음. 화면 아래에 붙는 자리는 화면이 정한다 */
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

/** 초대가 꺼져 있으면 버튼 자리만 비활성으로 남긴다. 까닭은 화면이 알린다 */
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
  const kakaoIconSize = fontScaledSize(KAKAO_ICON_SIZE);
  const iconSize = fontScaledSize(SHARE_ICON_SIZE);

  return (
    <VStack gap={8}>
      <Button
        testID="invite-share-kakao"
        className="bg-kakao"
        isDisabled={isDisabled}
        onPress={() => onShare('kakao')}
      >
        <KakaoIcon width={kakaoIconSize} height={kakaoIconSize} />
        <Button.Label className="text-black">{t('share.kakao')}</Button.Label>
      </Button>

      {/* 글자가 커서 한 줄에 둘이 들어가지 않으면 다음 줄로 내려간다 */}
      <HStack gap={8} wrap="wrap">
        <Button
          testID="invite-share-copy-link"
          size="md"
          variant="tertiary"
          className={HALF_BUTTON_CLASS_NAME}
          isDisabled={isDisabled}
          onPress={() => onShare('copy_link')}
        >
          {isCopied ? (
            <CheckIcon width={iconSize} height={iconSize} colorClassName="text-accent" />
          ) : (
            <CopyIcon width={iconSize} height={iconSize} colorClassName="text-foreground" />
          )}
          <Button.Label>{t('share.copyLink')}</Button.Label>
        </Button>
        <Button
          testID="invite-share-system"
          size="md"
          variant="tertiary"
          className={HALF_BUTTON_CLASS_NAME}
          isDisabled={isDisabled}
          onPress={() => onShare('system')}
        >
          <ShareIcon width={iconSize} height={iconSize} colorClassName="text-foreground" />
          <Button.Label>{t('share.system')}</Button.Label>
        </Button>
      </HStack>
    </VStack>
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
