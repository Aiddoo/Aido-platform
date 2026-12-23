import BackIcon from '@assets/toolbar-icons/back.png';

/** Android는 네이티브 헤더가 직접 그리는 뒤로 화살표(←)와 같은 모양이다. 다르면 화면마다 모양이 섞여 보인다 */
export const STACK_BACK_ICON = process.env.EXPO_OS === 'ios' ? 'chevron.backward' : BackIcon;
