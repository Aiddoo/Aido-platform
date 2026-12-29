import { USER_TAG_LENGTH } from '@aido/api/vocabulary';
import { useCopyToClipboardWithFeedback } from '@src/shared/hooks/use-copy-to-clipboard-with-feedback';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  CopyIcon,
  H4,
  HStack,
  SettingsListGroup,
  TextSkeleton,
  VStack,
  Text,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

import { USER_LOG_EVENT } from '../constants/user-log-events';
import { selectUserProfile, useGetMeQueryOptions } from '../queries/user.queries';
import { formatUserHashtag } from '../utils/user-tag.view-model';
import { UserMascot } from './user-mascot';

type ProfileHeaderProps = Omit<ComponentProps<typeof VStack>, 'children'>;

/** 프로필 화면 맨 위의 고양이, 이름, 해시태그. 마이 첫 화면에서 줄인 이름도 여기서는 끝까지 보인다 */
export function ProfileHeader(props: ProfileHeaderProps) {
  const { t } = useTranslation('user');
  const { data: user } = useSuspenseQuery({ ...useGetMeQueryOptions(), select: selectUserProfile });
  const name = user.name ?? t('profile.defaultName');

  return (
    <VStack align="center" gap={8} {...props}>
      <UserMascot alt={t('profile.avatarAlt', { name })} profileImage={user.profileImage} />
      <VStack align="center">
        <H4 align="center">{name}</H4>
        <CopyTagButton userTag={user.userTag} />
      </VStack>
    </VStack>
  );
}

function CopyTagButton({ userTag }: { userTag: string }) {
  const { t } = useTranslation('user');
  const fontScaledSize = useFontScaledSize();
  const copy = useCopyToClipboardWithFeedback();

  const handleCopyPress = () =>
    copy(userTag, {
      successMessage: t('profile.tagCopied'),
      successDescription: t('profile.tagCopiedDescription', { count: USER_TAG_LENGTH }),
      failureMessage: t('profile.tagCopyFailed'),
      failureLogEvent: USER_LOG_EVENT.TAG_COPY_FAILED,
    });

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={t('profile.copyTag')}
      onPress={handleCopyPress}
      className="min-h-11 justify-center rounded-field px-3 active:opacity-70"
    >
      <HStack align="center" gap={4}>
        <Text size="b3" color="muted">
          {formatUserHashtag(userTag)}
        </Text>
        <CopyIcon
          width={fontScaledSize(16)}
          height={fontScaledSize(16)}
          colorClassName="text-muted"
          faceColorClassName="text-accent-face-muted"
        />
      </HStack>
    </PressableFeedback>
  );
}

function ProfileHeaderLoading(props: ProfileHeaderProps) {
  return (
    <VStack align="center" gap={8} {...props}>
      <Skeleton className="size-28 rounded-full" />
      <VStack align="center">
        <TextSkeleton size="t3" className="w-24" />
        <VStack align="center" justify="center" className="min-h-11">
          <TextSkeleton size="b3" className="w-20" />
        </VStack>
      </VStack>
    </VStack>
  );
}
ProfileHeader.Loading = ProfileHeaderLoading;

ProfileHeader.Error = SettingsListGroup.Error;
