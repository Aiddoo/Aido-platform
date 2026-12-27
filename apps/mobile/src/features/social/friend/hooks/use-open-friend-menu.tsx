import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import {
  type ModerationAction,
  ModerationMenu,
} from '@src/features/social/moderation/components/moderation-menu';
import { createProfileReportTarget } from '@src/features/social/moderation/domains/user-report.model';
import { HStack, Text, useOpenSheet, VStack } from '@src/shared/ui';
import { useRouter } from 'expo-router';

interface FriendMenuTarget {
  id: string;
  displayName: string;
  profileImage: string | null;
}

/** 친구 한 사람에게 할 수 있는 일을 시트로 연다. 고르면 시트를 내리고 그 화면으로 간다 */
export function useOpenFriendMenu() {
  const openSheet = useOpenSheet();
  const router = useRouter();

  return async ({ id, displayName, profileImage }: FriendMenuTarget) => {
    const choice = await openSheet<ModerationAction>((close) => (
      <FriendMenu displayName={displayName} profileImage={profileImage} onChange={close} />
    ));

    if (choice === 'report') {
      const { targetType } = createProfileReportTarget({ userId: id });
      router.push({
        pathname: '/users/[userId]/report',
        params: { userId: id, name: displayName, targetType },
      });
    }
    if (choice === 'block') {
      router.push({
        pathname: '/users/[userId]/block',
        params: { userId: id, name: displayName },
      });
    }
  };
}

interface FriendMenuProps extends Omit<FriendMenuTarget, 'id'> {
  onChange: (action: ModerationAction) => void;
}

function FriendMenu({ displayName, profileImage, onChange }: FriendMenuProps) {
  return (
    <VStack gap={12}>
      <HStack align="center" gap={12}>
        <UserAvatar alt={displayName} className="size-11" profileImage={profileImage} />
        <Text size="b1" weight="bold" numberOfLines={1} className="flex-1">
          {displayName}
        </Text>
      </HStack>
      <ModerationMenu className="-mx-4" onChange={onChange} />
    </VStack>
  );
}
