import { useMutation, useQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { useIsFocused } from 'expo-router';
import { match } from 'ts-pattern';

import { useTurnOnLocationServicesMutationOptions } from '../queries/weather-location-permission.mutations';
import { useUpdateWeatherLocationMutationOptions } from '../queries/weather.mutations';
import { useRetryWeatherLocationQueryOptions } from '../queries/weather.queries';
import type { LocationRecoveryReason } from '../utils/weather-location-recovery.view-model';

interface WeatherLocationRecovery {
  reason: LocationRecoveryReason;
  /** 누른 것이든 스스로 다시 찾는 것이든 위치를 찾는 중이다 */
  isFinding: boolean;
  /** 실패해도 reject하지 않는다. 안내가 남아 다시 누를 수 있다 */
  recover: () => Promise<void>;
}

/** 위치를 못 읽은 까닭에 맞는 해결 하나를 준다. 꺼져 있으면 켜고, 읽었는데 서버에 없으면 다시 등록하고, 그 밖에는 다시 찾는다 */
export function useWeatherLocationRecovery(): WeatherLocationRecovery {
  // 스스로 다시 찾는 폴링이 다른 화면에 가려진 동안 GPS를 켜지 않게 구독을 끊는다
  const isFocused = useIsFocused();
  const {
    data: reading,
    isFetching,
    refetch,
  } = useQuery({ ...useRetryWeatherLocationQueryOptions(), subscribed: isFocused });
  const turnOnServices = useMutation(useTurnOnLocationServicesMutationOptions());
  const updateLocation = useMutation(useUpdateWeatherLocationMutationOptions());

  const recover = () =>
    match(reading)
      .with({ status: 'unavailable', reason: 'servicesOff' }, async () => {
        await turnOnServices.mutateAsync().catch(noop);
      })
      .with({ status: 'located' }, async ({ registered: { latitude, longitude } }) => {
        // 실패 안내는 mutation의 meta.errorFeedback이 맡는다
        await updateLocation.mutateAsync({ latitude, longitude }).catch(noop);
      })
      .otherwise(async () => {
        await refetch();
      });

  return {
    // 읽은 위치가 없는 실패는 등록 요청의 실패다. 위치는 찾았으므로 못 찾았다고 하지 않는다
    reason: reading?.status === 'unavailable' ? reading.reason : 'notRegistered',
    isFinding: isFetching || turnOnServices.isPending || updateLocation.isPending,
    recover,
  };
}
