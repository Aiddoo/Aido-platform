import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { createProfileReportTarget } from '@src/features/social/moderation/domains/user-report.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  BlockIcon,
  FlagIcon,
  HStack,
  ListRow,
  type DuotoneIcon,
  Text,
  useOpenSheet,
  VStack,
} from '@src/shared/ui';
import { useRouter } from 'expo-router';

const ACTION_ICON_SIZE = 21;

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
    const choice = await openSheet<'report' | 'block'>((close) => (
      <FriendMenu
        displayName={displayName}
        profileImage={profileImage}
        onReport={() => close('report')}
        onBlock={() => close('block')}
      />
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
  onReport: () => void;
  onBlock: () => void;
}

function FriendMenu({ displayName, profileImage, onReport, onBlock }: FriendMenuProps) {
  const { t } = useTranslation('moderation');

  return (
    <VStack gap={8}>
      <HStack align="center" gap={12} className="px-2">
        <UserAvatar alt={displayName} className="size-11" profileImage={profileImage} />
        <Text size="b1" weight="bold" numberOfLines={1} className="flex-1">
          {displayName}
        </Text>
      </HStack>
      <VStack>
        <FriendMenuItem Icon={FlagIcon} label={t('menu.report')} onPress={onReport} />
        <FriendMenuItem Icon={BlockIcon} label={t('block.action')} onPress={onBlock} />
      </VStack>
    </VStack>
  );
}

interface FriendMenuItemProps {
  Icon: DuotoneIcon;
  label: string;
  onPress: () => void;
}

function FriendMenuItem({ Icon, label, onPress }: FriendMenuItemProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ACTION_ICON_SIZE);

  return (
    <ListRow
      onPress={onPress}
      horizontalPadding="medium"
      className="min-h-13"
      left={
        <Icon
          width={iconSize}
          height={iconSize}
          colorClassName="text-danger-soft-foreground"
          faceColorClassName="text-danger/20"
        />
      }
      contents={
        <ListRow.Texts
          type="1RowTypeA"
          top={label}
          topProps={{ weight: 'semibold', color: 'danger' }}
        />
      }
    />
  );
}
