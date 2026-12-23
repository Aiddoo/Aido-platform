import AiIcon from '@assets/toolbar-icons/ai.png';
import CheckSquareIcon from '@assets/toolbar-icons/check-square.png';
import CheckIcon from '@assets/toolbar-icons/check.png';
import PinFilledIcon from '@assets/toolbar-icons/pin-filled.png';
import PinIcon from '@assets/toolbar-icons/pin.png';
import TrashIcon from '@assets/toolbar-icons/trash.png';

export const MEMO_TOOLBAR_ICON = {
  pin: process.env.EXPO_OS === 'ios' ? 'pin' : PinIcon,
  pinned: process.env.EXPO_OS === 'ios' ? 'pin.fill' : PinFilledIcon,
  save: process.env.EXPO_OS === 'ios' ? 'checkmark' : CheckIcon,
  ai: process.env.EXPO_OS === 'ios' ? 'sparkles' : AiIcon,
  convertToTodo: process.env.EXPO_OS === 'ios' ? 'checkmark.square' : CheckSquareIcon,
  delete: process.env.EXPO_OS === 'ios' ? 'trash' : TrashIcon,
} as const;
