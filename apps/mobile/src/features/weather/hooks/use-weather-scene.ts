import { useQuery } from '@tanstack/react-query';

import { shouldFetchReport } from '../domains/location-reading.model';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import {
  getWeatherScene,
  type WeatherScene,
  type WeatherSceneInput,
} from '../utils/weather-scene.view-model';
import { useWeatherLocation } from './use-weather-location';

/** 리포트를 받기 전에는 하늘을 그리지 않지만 장면 계산에는 값이 있어야 해 맑은 낮으로 둔다 */
const DEFAULT_SCENE_INPUT: WeatherSceneInput = {
  condition: 'CLEAR',
  isDaylight: true,
  precipitationIntensity: 0,
  cloudCover: 0,
  windSpeed: 0,
  moonPhase: null,
  latitude: 0,
};

/** 리포트가 없거나 실패해도 화면을 막지 않도록 Suspense·오류 경계 밖에서 구독한다 */
export function useWeatherScene(): WeatherScene {
  const location = useWeatherLocation();
  const { data: sceneInput } = useQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.scene,
    enabled: shouldFetchReport(location.status),
  });
  return getWeatherScene(sceneInput ?? DEFAULT_SCENE_INPUT);
}
