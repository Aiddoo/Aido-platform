import type { AppIconGateway } from '@src/core/ports/app-icon-gateway';

import { mockMethod } from '../mock-method';

/** 기본은 지원하는 기기에서 기본 아이콘을 쓰는 상태다(`MainActivity` 켜짐). 바꾸면 요청한 이름을 그대로 돌려준다 */
export function createAppIconGatewayStub(): jest.Mocked<AppIconGateway> {
  return {
    isAvailable: mockMethod<AppIconGateway['isAvailable']>(() => true),
    getCurrentIcon: mockMethod<AppIconGateway['getCurrentIcon']>(async () => null),
    changeIcon: mockMethod<AppIconGateway['changeIcon']>(async (name) => name),
    loadMainActivityState: mockMethod<AppIconGateway['loadMainActivityState']>(async () => {}),
    isMainActivityDisabled: mockMethod<AppIconGateway['isMainActivityDisabled']>(() => false),
    subscribeMainActivityState: mockMethod<AppIconGateway['subscribeMainActivityState']>(
      () => () => {},
    ),
  };
}
