import { createEventChannel } from '@src/core/events/event-channel';
import type { AppIconGateway } from '@src/core/ports/app-icon-gateway';
import * as AppIcon from 'expo-quick-actions/icon';

import { doesIconDisableMainActivity } from './main-activity-state';

export function createExpoAppIconGateway(): AppIconGateway {
  const mainActivityStateChannel = createEventChannel('main-activity-state');
  let isMainActivityDisabled = false;

  const setMainActivityDisabled = (isDisabled: boolean) => {
    if (process.env.EXPO_OS !== 'android' || isDisabled === isMainActivityDisabled) {
      return;
    }
    isMainActivityDisabled = isDisabled;
    mainActivityStateChannel.emit();
  };

  return {
    isAvailable: () => AppIcon.isSupported && !!AppIcon.getIcon && !!AppIcon.setIcon,
    getCurrentIcon: async () => {
      if (!AppIcon.getIcon) {
        throw new Error('App icon module is unavailable');
      }
      return AppIcon.getIcon();
    },
    changeIcon: async (name) => {
      if (!AppIcon.setIcon) {
        throw new Error('App icon module is unavailable');
      }
      const appliedName = await AppIcon.setIcon(name);
      // Android 네이티브는 바꾸지 못하면 던지지 않고 요청과 다른 값(false)을 돌려준다
      if (appliedName === name) {
        setMainActivityDisabled(doesIconDisableMainActivity(name));
      }
      return appliedName;
    },
    loadMainActivityState: async () => {
      if (process.env.EXPO_OS !== 'android' || !AppIcon.getIcon) {
        return;
      }
      try {
        setMainActivityDisabled(doesIconDisableMainActivity(await AppIcon.getIcon()));
      } catch {
        // 모르면 꺼진 것으로 본다. 앱 색은 그대로이고, 반대로 틀리면 앱이 열리지 않는다
        setMainActivityDisabled(true);
      }
    },
    isMainActivityDisabled: () => isMainActivityDisabled,
    subscribeMainActivityState: mainActivityStateChannel.subscribe,
  };
}
