import type { ApiError } from '@src/core/errors/api-error';
import { fail, ok, type Result } from '@src/core/errors/result';
import type { AppLogger } from '@src/core/ports/app-logger';
import {
  type LocationCoordinates,
  type LocationGateway,
  LocationUnavailableError,
  type TurnOnLocationServicesResult,
} from '@src/core/ports/location-gateway';
import type { OsPermission } from '@src/core/ports/os-permission';
import type { SyncStorage } from '@src/core/ports/sync-storage';
import { getErrorMessage } from '@src/shared/errors';
import { readStoredValue, writeStoredValue } from '@src/shared/storage/define-stored-value';
import { getOsPermissionAccess } from '@src/shared/utils/get-os-permission-access';

import type { WeatherApi } from '../apis/weather.api';
import { WEATHER_LOG_EVENT } from '../constants/weather-log-events';
import {
  type Coordinates,
  getNextLocationRevision,
  type LocationReading,
  LocationReadingPolicy,
  type LocationUnavailableReason,
  shouldRelocate,
} from '../domains/location-reading.model';
import { weatherLocationPermissionGrantedStoredValue } from '../schemas/weather-location-permission-storage.schema';

/** 위치 읽기 실패는 위치 없이 이어 가고 등록 실패는 다시 던진다. 보고는 부른 훅이 한다 */
export interface UnexpectedLocationFailure {
  step: 'read' | 'register';
  error: unknown;
}

interface ResolveLocationInput {
  /** 직전에 읽은 위치. 충분히 움직이지 않았으면 다시 등록하지 않는다. */
  previous: LocationReading | undefined;
  signal: AbortSignal;
  /** 등록을 마친 뒤 같은 리비전 리포트가 쓴 위치. 같은 격자면 리포트를 다시 받지 않는다. */
  findReportLocation: (revision: number) => Promise<Coordinates | null>;
  onUnexpectedFailure: (failure: UnexpectedLocationFailure) => void;
}

type CoordinatesRead =
  | { isFound: true; coordinates: LocationCoordinates }
  | { isFound: false; reason: LocationUnavailableReason };

interface WeatherLocationServicePorts {
  gateway: Pick<
    LocationGateway,
    | 'getPermission'
    | 'requestPermission'
    | 'recheckPermission'
    | 'turnOnServices'
    | 'getCoordinates'
    | 'getPlace'
  >;
  weatherApi: Pick<WeatherApi, 'updateLocation'>;
  storage: SyncStorage;
  logger: AppLogger;
}

export class WeatherLocationService {
  readonly #gateway: WeatherLocationServicePorts['gateway'];
  readonly #weatherApi: Pick<WeatherApi, 'updateLocation'>;
  readonly #storage: SyncStorage;
  readonly #logger: AppLogger;

  constructor({ gateway, weatherApi, storage, logger }: WeatherLocationServicePorts) {
    this.#gateway = gateway;
    this.#weatherApi = weatherApi;
    this.#storage = storage;
    this.#logger = logger;
  }

  /** 안내에서 '계속'을 누른 뒤에만 부른다. 처음 묻는 권한 창은 설명 없이 띄우지 않는다 */
  requestPermission = async (): Promise<OsPermission | null> => {
    try {
      const permission = await this.#gateway.requestPermission();
      this.#rememberGranted(permission);
      return permission;
    } catch (error) {
      this.#logger.warn(WEATHER_LOG_EVENT.LOCATION_PERMISSION_REQUEST_FAILED, {
        error: getErrorMessage(error),
      });
      return null;
    }
  };

  turnOnServices = (): Promise<TurnOnLocationServicesResult> => this.#gateway.turnOnServices();

  // 직전 위치도 없으면 unavailable로 서버 저장 위치를 쓰게 한다. 등록 거절(4xx)은 fail, 네트워크·서버 장애는 throw다
  resolveLocation = async ({
    previous,
    signal,
    findReportLocation,
    onUnexpectedFailure,
  }: ResolveLocationInput): Promise<Result<LocationReading, ApiError>> => {
    const previousLocated = previous?.status === 'located' ? previous : null;
    const access = getOsPermissionAccess(await this.#readPermission(previousLocated));
    if (access === 'ask' && previousLocated != null) {
      return ok(LocationReadingPolicy.withLastKnown(previousLocated, { isLastKnown: true }));
    }
    if (access !== 'granted') {
      return ok({ status: access === 'ask' ? 'needsPermission' : 'denied' });
    }

    const revision = LocationReadingPolicy.getRevision(previous ?? null);
    const read = await this.#readCoordinates(signal, onUnexpectedFailure);
    if (!read.isFound) {
      // 권한은 허용된 상태이므로 이전 위치를 보여 주더라도 허용 안내가 남지 않게 마지막 위치 표시를 푼다
      return ok(
        previousLocated == null
          ? { status: 'unavailable', reason: read.reason, revision }
          : LocationReadingPolicy.withLastKnown(previousLocated, { isLastKnown: false }),
      );
    }
    const { coordinates } = read;
    const placeRead = this.#gateway.getPlace(coordinates, signal);

    if (previousLocated != null && !shouldRelocate(coordinates, previousLocated.registered)) {
      return ok(LocationReadingPolicy.withPlaceRead(previousLocated, await placeRead));
    }

    // getPlace는 실패 대신 빈 이름으로 끝나 등록 결과만 흐름을 정한다
    const [place, registration] = await Promise.all([
      placeRead,
      this.#registerLocation(coordinates, signal, onUnexpectedFailure),
    ]);
    if (!registration.ok) {
      return fail(registration.error);
    }
    const registered = registration.value;
    const reportLocation = await findReportLocation(revision);
    return ok({
      status: 'located',
      registered,
      place: place.name,
      countryCode: place.countryCode,
      isLastKnown: false,
      revision: getNextLocationRevision(revision, { registered, reportLocation }),
    });
  };

  /** 허용한 적 있는 사용자의 권한이 정해지지 않은 상태로 읽히면 한 번 더 확인한다. 직전 위치는 캐시가 비면 사라져 기기 허용 여부도 본다 */
  #readPermission = async (
    previousLocated: Extract<LocationReading, { status: 'located' }> | null,
  ): Promise<OsPermission> => {
    const permission = await this.#gateway.getPermission();
    if (getOsPermissionAccess(permission) !== 'ask') {
      this.#rememberGranted(permission);
      return permission;
    }
    const hasBeenGranted =
      previousLocated != null ||
      readStoredValue(this.#storage, weatherLocationPermissionGrantedStoredValue);
    if (!hasBeenGranted) {
      return permission;
    }
    const rechecked = await this.#gateway.recheckPermission();
    this.#rememberGranted(rechecked);
    return rechecked;
  };

  #rememberGranted = (permission: OsPermission) => {
    writeStoredValue(
      this.#storage,
      weatherLocationPermissionGrantedStoredValue,
      getOsPermissionAccess(permission) === 'granted',
    );
  };

  #readCoordinates = async (
    signal: AbortSignal,
    onUnexpectedFailure: ResolveLocationInput['onUnexpectedFailure'],
  ): Promise<CoordinatesRead> => {
    try {
      return { isFound: true, coordinates: await this.#gateway.getCoordinates(signal) };
    } catch (error) {
      if (signal.aborted) {
        return { isFound: false, reason: 'notFound' };
      }
      if (error instanceof LocationUnavailableError) {
        this.#logger.info(WEATHER_LOG_EVENT.LOCATION_READ_FAILED, { reason: error.reason });
        return { isFound: false, reason: error.reason };
      }
      this.#logger.warn(WEATHER_LOG_EVENT.LOCATION_READ_FAILED, { reason: 'unexpected' });
      onUnexpectedFailure({ step: 'read', error });
      return { isFound: false, reason: 'notFound' };
    }
  };

  #registerLocation = async (
    coordinates: LocationCoordinates,
    signal: AbortSignal,
    onUnexpectedFailure: ResolveLocationInput['onUnexpectedFailure'],
  ) => {
    try {
      const result = await this.#weatherApi.updateLocation(coordinates, signal);
      if (!result.ok && !signal.aborted) {
        this.#logger.warn(WEATHER_LOG_EVENT.LOCATION_REGISTER_FAILED, {
          serverErrorCode: result.error.code,
        });
      }
      return result;
    } catch (error) {
      if (!signal.aborted) {
        onUnexpectedFailure({ step: 'register', error });
      }
      throw error;
    }
  };
}
