import type { ExternalLinkGateway, SettingsApp } from '@src/core/ports/external-link-gateway';
import type { IncomingLinkGateway } from '@src/core/ports/incoming-link-gateway';

import { mockMethod } from '../mock-method';

interface ExternalLinkGatewayStubOptions {
  /** false면 앱 설정 화면이 없는 Mac(Designed for iPad)이다 */
  canOpenSettings?: boolean;
  /** Mac(Designed for iPad)은 `{ device: 'desktop', hasAppsMenu: true }`다 */
  settingsApp?: SettingsApp;
}

/** 어떤 링크든 열리고 앱 설정 화면이 있는, 설정 > 앱 메뉴가 있는 휴대폰이 기본값이다 */
export function createExternalLinkGatewayStub({
  canOpenSettings = true,
  settingsApp = { device: 'phone', hasAppsMenu: true },
}: ExternalLinkGatewayStubOptions = {}): jest.Mocked<ExternalLinkGateway> {
  return {
    open: mockMethod<ExternalLinkGateway['open']>(async () => {}),
    openInAppBrowser: mockMethod<ExternalLinkGateway['openInAppBrowser']>(async () => {}),
    openSettings: mockMethod<ExternalLinkGateway['openSettings']>(async () => {}),
    canOpenSettings,
    settingsApp,
  };
}

export interface IncomingLinkGatewayStub extends jest.Mocked<IncomingLinkGateway> {
  /** 앱이 켜진 채 링크가 들어온 것처럼 알린다 */
  emit(url: string): void;
  /** 남은 구독 수. 내린 앱이 구독을 남겼는지 본다 */
  getListenerCount(): number;
}

/** 링크 없이 켠 앱이 기본값이다 */
export function createIncomingLinkGatewayStub(): IncomingLinkGatewayStub {
  const listeners = new Set<(url: string) => void>();

  return {
    getInitialUrl: mockMethod<IncomingLinkGateway['getInitialUrl']>(async () => null),
    subscribe: mockMethod<IncomingLinkGateway['subscribe']>((listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
    emit: (url) => {
      const currentListeners = [...listeners];
      for (const listener of currentListeners) {
        listener(url);
      }
    },
    getListenerCount: () => listeners.size,
  };
}
