import { createEventChannel } from '@src/core/events/event-channel';
import { useIsFocused } from 'expo-router';
import { useSyncExternalStore } from 'react';

export function createRouteFocusFake() {
  let isFocused = true;
  const changes = createEventChannel('route-focus');
  jest
    .mocked(useIsFocused)
    .mockImplementation(() => useSyncExternalStore(changes.subscribe, () => isFocused));

  return {
    setFocused(next: boolean) {
      isFocused = next;
      changes.emit();
    },
  };
}
