import type { ViewCaptureGateway } from '@src/core/ports/view-capture-gateway';
import { releaseCapture } from 'react-native-view-shot';

export const viewShotViewCaptureGateway: ViewCaptureGateway = {
  capture: async (handle) => (handle == null ? null : handle.capture()),
  release: releaseCapture,
};
