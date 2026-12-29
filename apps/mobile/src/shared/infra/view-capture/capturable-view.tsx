import type { ViewCaptureHandle } from '@src/core/ports/view-capture-gateway';
import { type PropsWithChildren, type Ref, useImperativeHandle, useRef } from 'react';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';

export function CapturableView({
  ref,
  children,
}: PropsWithChildren<{ ref: Ref<ViewCaptureHandle> }>) {
  const viewShotRef = useRef<ViewShotRef>(null);

  useImperativeHandle(
    ref,
    () => ({ capture: async () => (await viewShotRef.current?.capture?.()) ?? null }),
    [],
  );

  return (
    <ViewShot ref={viewShotRef} options={{ format: 'png', quality: 1 }}>
      {children}
    </ViewShot>
  );
}
