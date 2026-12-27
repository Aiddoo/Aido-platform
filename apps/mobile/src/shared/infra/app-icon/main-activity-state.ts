/** `expo-quick-actions`가 Android에서 기본 아이콘(`MainActivity`)을 부르는 이름 */
const ANDROID_DEFAULT_ICON_NAME = 'Default';

/** 다른 아이콘은 `MainActivity`를 끄고 그 아이콘의 activity-alias만 켠다 */
export function doesIconDisableMainActivity(iconName: string | null): boolean {
  return iconName != null && iconName !== ANDROID_DEFAULT_ICON_NAME;
}
