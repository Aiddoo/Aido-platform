import { createErrorReporterStub, createNetworkStatusGatewayStub } from '@src/testing/core';
import { onlineManager } from '@tanstack/react-query';

import { connectOnlineManager } from './online-manager';

describe('connectOnlineManager', () => {
  let disconnect: () => void = () => {};

  afterEach(() => {
    disconnect();
  });

  it('기기 연결이 끊겼다가 돌아오면 React Query 온라인 상태가 따라 바뀐다', () => {
    // Given
    const network = createNetworkStatusGatewayStub();
    const errorReporter = createErrorReporterStub();
    disconnect = connectOnlineManager({
      networkStatus: network,
      errorReporter,
    });

    // When
    network.emit(false);
    const offline = onlineManager.isOnline();
    network.emit(true);

    // Then
    expect(offline).toBe(false);
    expect(onlineManager.isOnline()).toBe(true);
  });

  it('같은 상태가 반복돼도 전환마다 breadcrumb를 한 번만 남긴다', () => {
    // Given
    const network = createNetworkStatusGatewayStub();
    const errorReporter = createErrorReporterStub();
    disconnect = connectOnlineManager({
      networkStatus: network,
      errorReporter,
    });

    // When
    network.emit(false);
    network.emit(false);
    network.emit(true);
    network.emit(true);

    // Then
    expect(errorReporter.addBreadcrumb.mock.calls.map(([{ message }]) => message)).toEqual([
      'network_offline',
      'network_online',
    ]);
  });

  it('연결을 해제하면 기기 상태 구독을 끝내고 온라인으로 되돌린다', () => {
    // Given
    const network = createNetworkStatusGatewayStub();
    const errorReporter = createErrorReporterStub();
    const disconnectNow = connectOnlineManager({
      networkStatus: network,
      errorReporter,
    });
    network.emit(false);

    // When
    disconnectNow();
    network.emit(false);

    // Then
    expect(onlineManager.isOnline()).toBe(true);
  });
});
