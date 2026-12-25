import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ChatBubbleIcon,
  H4,
  ListRow,
  PawIcon,
  type StyledIcon,
  useOpenSheet,
  VStack,
} from '@src/shared/ui';

const ACTION_ICON_SIZE = 21;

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

  return (
    <VStack gap={8}>
      <H4 numberOfLines={2} className="px-2">
        {title}
      </H4>
      <VStack>
        <FriendTodoMenuItem Icon={ChatBubbleIcon} label={t('detail.open')} onPress={onOpenDetail} />
        {onNudge != null && (
          <FriendTodoMenuItem Icon={PawIcon} label={t('friendTodo.nudge')} onPress={onNudge} />
        )}
      </VStack>
    </VStack>
  );
}

interface FriendTodoMenuItemProps {
  Icon: StyledIcon;
  label: string;
  onPress: () => void;
}

function FriendTodoMenuItem({ Icon, label, onPress }: FriendTodoMenuItemProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ACTION_ICON_SIZE);

  return (
    <ListRow
      onPress={onPress}
      horizontalPadding="medium"
      className="min-h-13"
      left={<Icon width={iconSize} height={iconSize} colorClassName="text-foreground" />}
      contents={<ListRow.Texts type="1RowTypeA" top={label} topProps={{ weight: 'semibold' }} />}
    />
  );
}
