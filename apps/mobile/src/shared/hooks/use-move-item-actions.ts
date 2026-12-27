import { useTranslation } from '@src/shared/i18n';
import type { NamedAccessibilityAction } from '@src/shared/utils/accessibility-actions';
import { AccessibilityInfo } from 'react-native';

import type { MoveOffset, MovedPosition } from './use-reorderable-list';

interface MoveItemActionsOptions<TId> {
  id: TId;
  isFirst: boolean;
  isLast: boolean;
  /** `useReorderableList`의 `moveItem` */
  onMove: (id: TId, offset: MoveOffset) => MovedPosition | null;
}

/** 끌 수 없는 사람이 한 칸씩 옮기는 동작. 맨 위에는 위로가, 맨 아래에는 아래로가 없다 */
export function useMoveItemActions<TId>({
  id,
  isFirst,
  isLast,
  onMove,
}: MoveItemActionsOptions<TId>): NamedAccessibilityAction[] {
  const { t } = useTranslation('common');

  const move = (offset: MoveOffset) => {
    const moved = onMove(id, offset);
    if (moved != null) {
      AccessibilityInfo.announceForAccessibilityWithOptions(
        t('reorder.moved', { position: moved.position, count: moved.itemCount }),
        { queue: true },
      );
    }
  };

  return [
    ...(isFirst ? [] : [{ name: 'moveUp', label: t('reorder.moveUp'), onAction: () => move(-1) }]),
    ...(isLast
      ? []
      : [{ name: 'moveDown', label: t('reorder.moveDown'), onAction: () => move(1) }]),
  ];
}
