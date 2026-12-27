import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ChatBubbleIcon,
  PawIcon,
  SettingsListGroup,
  Text,
  useOpenSheet,
  VStack,
} from '@src/shared/ui';

/** 발자국은 옅은 면이 없는 그림이라 `SettingsListGroup.Icon`에 넣지 못한다. 크기는 같다 */
const NUDGE_ICON_SIZE = 24;

interface FriendTodoMenuTarget {
  title: string;
  /** 지금 콕 찌를 수 있는지. 없으면 그 줄을 그리지 않는다 */
  canNudge: boolean;
}

/** 친구의 할 일을 길게 눌렀을 때의 시트. 링크 미리보기와 메뉴가 있는 iPhone 밖에서 같은 두 가지를 고른다 */
export function useOpenFriendTodoMenu() {
  const openSheet = useOpenSheet();

  return ({ title, canNudge }: FriendTodoMenuTarget) =>
    openSheet<'detail' | 'nudge'>((close) => (
      <FriendTodoMenu
        title={title}
        onOpenDetail={() => close('detail')}
        onNudge={canNudge ? () => close('nudge') : undefined}
      />
    ));
}

interface FriendTodoMenuProps {
  title: string;
  onOpenDetail: () => void;
  onNudge?: () => void;
}

function FriendTodoMenu({ title, onOpenDetail, onNudge }: FriendTodoMenuProps) {
  const { t } = useTranslation('todo');

  const fontScaledSize = useFontScaledSize();
  const nudgeIconSize = fontScaledSize(NUDGE_ICON_SIZE);

  return (
    <VStack gap={12}>
      <Text size="b1" weight="bold" numberOfLines={2}>
        {title}
      </Text>
      <SettingsListGroup className="-mx-4 bg-transparent py-0">
        <SettingsListGroup.Item
          icon={<SettingsListGroup.Icon Icon={ChatBubbleIcon} />}
          label={t('detail.open')}
          onPress={onOpenDetail}
        />
        {onNudge != null && (
          <SettingsListGroup.Item
            icon={
              <PawIcon
                width={nudgeIconSize}
                height={nudgeIconSize}
                colorClassName="text-foreground"
              />
            }
            label={t('friendTodo.nudge')}
            hasArrow={false}
            onPress={onNudge}
          />
        )}
      </SettingsListGroup>
    </VStack>
  );
}
