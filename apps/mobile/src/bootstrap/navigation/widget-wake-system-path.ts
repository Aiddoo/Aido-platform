import { ANDROID_WIDGET_WAKE_PATH } from '@src/features/device/widget/constants/widget.constants';

/**
 * Android 위젯이 목적지를 저장하고 앱만 앞으로 부르는 링크인지. 이동은 저장한 목적지(`useWidgetAppEntry`)가 맡으므로
 * 켜진 앱에서 이 링크까지 이동하면 방금 연 화면을 덮는다
 */
export function isWidgetWakeLink(url: string, appScheme: string): boolean {
  return url === `${appScheme}://${ANDROID_WIDGET_WAKE_PATH}`;
}
