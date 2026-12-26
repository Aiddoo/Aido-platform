/** `expo-quick-actions`가 Android에서 기본 아이콘(`MainActivity`)을 부르는 이름 */
const ANDROID_DEFAULT_ICON_NAME = 'Default';

/** 다른 아이콘을 고르면 그 activity-alias를 켜고, 앱을 떠난 뒤 `MainActivity`를 끈다. 아직 켜져 있어도 곧 꺼질 것으로 본다 */
export function doesIconDisableMainActivity(iconName: string | null): boolean {
  return iconName != null && iconName !== ANDROID_DEFAULT_ICON_NAME;
}
