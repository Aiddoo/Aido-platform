import { useWeatherLocationService } from '@src/bootstrap/providers/di-context';
import { useTrack } from '@src/shared/analytics';
import { useOpenAppSettings } from '@src/shared/hooks/use-open-app-settings';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';

import { toPermissionResult } from '../utils/weather-analytics';
import { refetchWeatherLocation } from './weather-cache';
import { WEATHER_MUTATION_KEYS } from './weather-mutation-keys';

/** 안내의 '계속'을 눌렀을 때만 시스템 위치 창을 띄운다. 권한은 위치 읽기가 함께 읽으므로 끝나면 위치를 다시 읽는다 */
export function useRequestWeatherLocationPermissionMutationOptions() {
  const weatherLocationService = useWeatherLocationService();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();

  return mutationOptions({
    mutationKey: WEATHER_MUTATION_KEYS.requestLocationPermission(),
    // 권한 창은 기기 안에서 뜨므로 오프라인에서도 멈추지 않는다
    networkMode: 'always',
    mutationFn: () => weatherLocationService.requestPermission(),
    onSuccess: (permission) => {
      trackEvent('weather_location_permission_result', {
        result: toPermissionResult(permission),
      });
    },
    onSettled: () => refetchWeatherLocation(queryClient),
    // 창을 띄우지 못하면 서비스가 로그만 남기고 안내가 그대로 남는다
    meta: { errorFeedback: false },
  });
}

/** 켜는 창을 띄울 수 없는 기기는 설정 앱을 연다. 돌아오면 위치 쿼리가 포커스에서 다시 읽는다 */
export function useTurnOnLocationServicesMutationOptions() {
  const weatherLocationService = useWeatherLocationService();
  const queryClient = useQueryClient();
  const appSettings = useOpenAppSettings();

  return mutationOptions({
    mutationKey: WEATHER_MUTATION_KEYS.turnOnLocationServices(),
    networkMode: 'always',
    mutationFn: async () => {
      const result = await weatherLocationService.turnOnServices();
      if (result === 'settingsOnly') {
        await appSettings.open();
      }
      return result;
    },
    onSettled: () => refetchWeatherLocation(queryClient),
    // 거절하면 안내가 그대로 남아 다시 켤 수 있다
    meta: { errorFeedback: false },
  });
}
