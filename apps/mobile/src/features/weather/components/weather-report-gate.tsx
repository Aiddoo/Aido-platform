import { useTrackView } from '@src/shared/analytics';
import { useTranslation } from '@src/shared/i18n';
import {
  QueryErrorActions,
  type QueryErrorFallbackProps,
  Result,
  ErrorIllustration,
  LocationIllustration,
  OfflineIllustration,
} from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { type ComponentProps, createContext, type ReactNode, Suspense, use } from 'react';
import { match, P } from 'ts-pattern';

import {
  isLocationNotRegisteredError,
  isOfflineError,
  isTimeoutError,
  isWeatherProviderUnavailableError,
} from '../domains/weather.error';
import { useWeatherOpenKey } from '../hooks/use-weather-entry-params';
import { useWeatherLocation } from '../hooks/use-weather-location';
import { useWeatherLocationRecovery } from '../hooks/use-weather-location-recovery';
import { useWeatherReportGateQueryOptions } from '../queries/weather.queries';
import { toWeatherReportFailedCause } from '../utils/weather-analytics';
import { getLocationRecoveryCopy } from '../utils/weather-location-recovery.view-model';
import { WeatherHero } from './weather-hero';

const WeatherReportReadyContext = createContext(false);

interface WeatherReportGateProps {
  children: ReactNode;
  renderLocationPrompt: (props: QueryErrorFallbackProps) => ReactNode;
}

// 위치 미등록은 안내를 그린다. 갱신 실패는 받은 리포트를 유지하고, 첫 조회 실패만 오류 경계로 보낸다.
export function WeatherReportGate({ children, renderLocationPrompt }: WeatherReportGateProps) {
  const isFocused = useIsFocused();
  const {
    data: isReady = false,
    error,
    refetch,
  } = useQuery(useWeatherReportGateQueryOptions(isFocused));

  if (!isReady && isLocationNotRegisteredError(error)) {
    return renderLocationPrompt({
      error,
      reset: () => {
        refetch();
      },
    });
  }

  return <WeatherReportReadyContext value={isReady}>{children}</WeatherReportReadyContext>;
}

function WeatherReportGateSuspense({ fallback = null, children }: ComponentProps<typeof Suspense>) {
  const isReady = use(WeatherReportReadyContext);
  return isReady ? <Suspense fallback={fallback}>{children}</Suspense> : fallback;
}
WeatherReportGate.Suspense = WeatherReportGateSuspense;

/** 리포트는 모든 블록이 같은 요청을 쓰므로 실패도 여기 한 곳에서만 보여 준다 */
function WeatherReportGateError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('weather');
  const location = useWeatherLocation();
  const [openKey] = useWeatherOpenKey();
  const cause = toWeatherReportFailedCause(error);
  // 위치 등록을 기다리는 동안은 실패가 아니라 로딩으로 보인다
  const isWaitingForLocation = cause === 'no_location' && location.status === 'checking';

  // 위치 확인이 다시 돌아 로딩과 실패를 오가도 같은 열기의 같은 원인은 한 번만 센다
  useTrackView(
    isWaitingForLocation
      ? null
      : { key: `${openKey}:${cause}`, event: ['weather_report_failed', { cause }] },
  );

  const retryButton = <QueryErrorActions.Retry onPress={reset} />;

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
        icon={<ErrorIllustration />}
        title={t('screen.providerUnavailable')}
        description={t('screen.retryLater')}
        button={retryButton}
      />
    ))
    .with(P.when(isTimeoutError), () => (
      <Result
        icon={<ErrorIllustration />}
        title={t('screen.timeout')}
        description={t('screen.retryLater')}
        button={retryButton}
      />
    ))
    .with(P.when(isOfflineError), () => (
      <Result
        icon={<OfflineIllustration />}
        title={t('screen.offline')}
        description={t('screen.offlineDescription')}
        button={retryButton}
      />
    ))
    .otherwise(() => (
      <Result
        icon={<ErrorIllustration />}
        title={t('screen.loadFailed')}
        description={t('screen.retryLater')}
        button={<QueryErrorActions onRetry={reset} />}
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
      icon={<LocationIllustration />}
      title={t(copy.title)}
      description={t(copy.description)}
      button={
        <Result.Button isDisabled={recovery.isFinding} onPress={handleRecover}>
          {t(copy.action)}
        </Result.Button>
      }
    />
  );
}
