import BlockIcon from '@assets/toolbar-icons/block.png';
import FlagIcon from '@assets/toolbar-icons/flag.png';
import MoreIcon from '@assets/toolbar-icons/more.png';

export const STACK_MORE_ICON = process.env.EXPO_OS === 'ios' ? 'ellipsis' : MoreIcon;

/** 네이티브 ⋯ 메뉴 항목 아이콘. 색은 시스템이 정한다 */
export const STACK_MENU_ICON = {
  report: process.env.EXPO_OS === 'ios' ? 'flag' : FlagIcon,
  block: process.env.EXPO_OS === 'ios' ? 'nosign' : BlockIcon,
} as const;
