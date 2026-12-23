import { AppError, type AppErrorOptions } from '@src/core/errors/app-error';

import type { OsPermission } from './os-permission';

/** servicesOff는 기기의 위치 서비스가 꺼진 것이고 notFound는 켜져 있는데 신호를 잡지 못한 것이다 */
export type LocationUnavailableReason = 'servicesOff' | 'notFound';

export class LocationUnavailableError extends AppError {
  override readonly name = 'LocationUnavailableError';
  readonly reason: LocationUnavailableReason;

  constructor(
    message: string,
    {
      reason = 'notFound',
      ...options
    }: AppErrorOptions & { reason?: LocationUnavailableReason } = {},
  ) {
    super(message, options);
    this.reason = reason;
  }
}

/** settingsOnly는 앱에서 켤 방법이 없어 설정 앱으로 가야 하는 기기(iOS)다 */
export type TurnOnLocationServicesResult = 'on' | 'declined' | 'settingsOnly';

export interface LocationCoordinates {
  latitude: number;
  longitude: number;
}

/** 큰 제목은 도시, 작은 위치 줄은 동네를 쓴다. */
export interface PlaceName {
  city: string;
  district: string | null;
}

export interface LocationGateway {
  getPermission(): Promise<OsPermission>;
  requestPermission(): Promise<OsPermission>;
  /** 이미 허용한 사용자의 권한을 앱을 켠 직후에 다시 확인한다. 처음 묻는 요청은 `requestPermission`이다. */
  recheckPermission(): Promise<OsPermission>;
  /** 기기의 위치 서비스를 켤지 묻는 시스템 창을 띄운다 */
  turnOnServices(): Promise<TurnOnLocationServicesResult>;
  getCoordinates(signal: AbortSignal): Promise<LocationCoordinates>;
  getPlace(
    coordinates: LocationCoordinates,
    signal: AbortSignal,
  ): Promise<{ countryCode: string | null; name: PlaceName | null }>;
}
