import { getErrorMessage } from '@src/shared/errors';
import { logger } from '@src/shared/infra/logger/global-logger';
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

import { ACCESSIBILITY_LOG_EVENT } from '../constants/accessibility-log-events';
import { createAccessibilitySettingStore } from '../stores/accessibility-setting-store';

const screenReader = createAccessibilitySettingStore({
  read: () => AccessibilityInfo.isScreenReaderEnabled(),
  listen: (onChange) => {
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', onChange);
    return () => subscription.remove();
  },
  onReadError: (error) => {
    logger.warn(ACCESSIBILITY_LOG_EVENT.SCREEN_READER_READ_FAILED, {
      error: getErrorMessage(error),
    });
  },
});

/** 첫 값을 읽기 전에는 꺼진 것으로 본다. 읽은 값이 꺼짐이면 다시 그리지 않는다 */
function getIsScreenReaderEnabled(): boolean {
  return screenReader.getSnapshot() ?? false;
}

export function useIsScreenReaderEnabled(): boolean {
  return useSyncExternalStore(screenReader.subscribe, getIsScreenReaderEnabled);
}
