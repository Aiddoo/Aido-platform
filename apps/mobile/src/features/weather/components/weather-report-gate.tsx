import { useTrackView } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';
import type { Button } from '@src/shared/ui';
import { type QueryErrorFallbackProps, Result, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { type ComponentProps, type ReactNode, Suspense } from 'react';
import { match, P } from 'ts-pattern';

import { LIGHT_BUTTON_TEXT_CLASS } from '../constants/weather-colors.constants';
import {
  isLocationNotRegisteredError,
  isOfflineError,
  isTimeoutError,
  isWeatherProviderUnavailableError,
} from '../domains/weather.error';
import { useWeatherOpenKey } from '../hooks/use-weather-entry-params';
import { useWeatherLocation } from '../hooks/use-weather-location';
import { useWeatherLocationRecovery } from '../hooks/use-weather-location-recovery';
import { useGetWeatherReportQueryOptions } from '../queries/weather.queries';
import { toWeatherReportFailedCause } from '../utils/weather-analytics';
import { getLocationRecoveryCopy } from '../utils/weather-location-recovery.view-model';
import { WeatherHero } from './weather-hero';

interface WeatherReportGateProps {
  children: ReactNode;
  /** 위치 미등록일 때 자식 대신 그린다. `WeatherReportGate.NotRegistered`를 화면의 자리에 놓는다 */
  fallback: ReactNode;
}

/**
 * 리포트 한 장을 나눠 보이는 칸들의 부모다. 칸은 `WeatherReportGate.Suspense`로 로딩 자리만 잡고, 리포트 실패는
 * 이 경계 하나가 `WeatherReportGate.Error`로 보인다. 위치 미등록(WEATHER_1902)은 장애가 아니라 위치 안내를 그릴
 * 상태라 경계로 던지지 않고 여기서 그린다. 개발 빌드는 경계가 잡은 오류도 화면을 덮는 Render Error로 띄운다
 */
export function WeatherReportGate({ children, fallback }: WeatherReportGateProps) {
  const { data: report, error } = useQuery(useGetWeatherReportQueryOptions());

  return report == null && isLocationNotRegisteredError(error) ? fallback : children;
}

/** 위치 미등록의 안내. 위치를 찾으면 리포트를 다시 받는다 */
function WeatherReportGateNotRegistered() {
  const { error, refetch } = useQuery(useGetWeatherReportQueryOptions());

  if (error == null) {
    return null;
  }
  return (
    <WeatherReportGate.Error
      error={error}
      reset={() => {
        refetch();
      }}
    />
  );
}
WeatherReportGate.NotRegistered = WeatherReportGateNotRegistered;

/** 리포트가 오기 전에는 블록을 마운트하지 않아, 위치 미등록 응답이 블록의 useSuspenseQuery로 던져지지 않는다 */
function WeatherReportGateSuspense({ fallback = null, children }: ComponentProps<typeof Suspense>) {
  const { data: report, error } = useQuery(useGetWeatherReportQueryOptions());

  if (report == null && (error == null || isLocationNotRegisteredError(error))) {
    return fallback;
  }
  return <Suspense fallback={fallback}>{children}</Suspense>;
}
WeatherReportGate.Suspense = WeatherReportGateSuspense;

/** 리포트는 모든 블록이 같은 요청을 쓰므로 실패도 여기 한 곳에서만 보여 준다 */
function WeatherReportGateError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['weather', 'common']);
  const location = useWeatherLocation();
  const [openKey] = useWeatherOpenKey();
  const cause = toWeatherReportFailedCause(error);
  // 위치 등록을 기다리는 동안은 실패가 아니라 로딩으로 보인다
  const isWaitingForLocation = cause === 'no_location' && location.status === 'checking';

  // 위치 확인이 다시 돌아 로딩과 실패를 오가도 같은 열기의 같은 원인은 한 번만 센다
  useTrackView(
    'weather_report_failed',
    isWaitingForLocation ? null : { key: `${openKey}:${cause}`, params: { cause } },
  );

  const retryButton = <SkyButton onPress={reset}>{t('common:actions.retry')}</SkyButton>;

  return match(error)
    .with(P.when(isLocationNotRegisteredError), () =>
      location.status === 'checking' ? (
        <WeatherHero.Loading />
      ) : (
        <LocationUnavailable onRecovered={reset} />
      ),
    )
    .with(P.when(isWeatherProviderUnavailableError), () => (
      <Result
        tone="onSky"
        pose="disconnected"
        title={t('weather:screen.providerUnavailable')}
        button={retryButton}
      />
    ))
    .with(P.when(isTimeoutError), () => (
      <Result
        tone="onSky"
        pose="disconnected"
        title={t('weather:screen.timeout')}
        button={retryButton}
      />
    ))
    .with(P.when(isOfflineError), () => (
      <Result
        tone="onSky"
        pose="disconnected"
        title={t('weather:screen.offline')}
        description={t('weather:screen.offlineDescription')}
        button={retryButton}
      />
    ))
    .otherwise(() => (
      <Result
        tone="onSky"
        pose="disconnected"
        title={t('weather:screen.loadFailed')}
        button={retryButton}
      />
    ));
}
WeatherReportGate.Error = WeatherReportGateError;

interface LocationUnavailableProps {
  onRecovered: () => void;
}

/** 까닭에 맞는 버튼 하나로 풀고, 보이는 동안 스스로도 다시 찾는다 */
function LocationUnavailable({ onRecovered }: LocationUnavailableProps) {
  const { t } = useTranslation('weather');
  const recovery = useWeatherLocationRecovery();
  const copy = getLocationRecoveryCopy(recovery);

  const handleRecover = async () => {
    await recovery.recover();
    onRecovered();
  };

  return (
    <Result
      tone="onSky"
      pose="disconnected"
      title={t(copy.title)}
      description={t(copy.description)}
      button={
        <SkyButton isDisabled={recovery.isFinding} onPress={handleRecover}>
          {t(copy.action)}
        </SkyButton>
      }
    />
  );
}

interface SkyButtonProps extends Omit<ComponentProps<typeof Button>, 'children' | 'className'> {
  children: string;
}

/** 하늘은 테마와 상관없이 낮·밤으로 바뀌어 버튼은 늘 밝은 면에 어두운 글자다 */
function SkyButton({ children, isDisabled = false, ...props }: SkyButtonProps) {
  return (
    <Result.Button className="bg-on-sky" isDisabled={isDisabled} {...props}>
      <Text
        size="b4"
        weight="semibold"
        className={cn(LIGHT_BUTTON_TEXT_CLASS, isDisabled && 'opacity-60')}
      >
        {children}
      </Text>
    </Result.Button>
  );
}
