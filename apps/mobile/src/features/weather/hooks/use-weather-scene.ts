import { useQuery } from '@tanstack/react-query';

import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import {
  getWeatherScene,
  type WeatherScene,
  type WeatherSceneInput,
} from '../utils/weather-scene.view-model';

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

/** 받아 둔 리포트를 읽기만 한다. 여기서 요청하면 실패한 뒤 안내 화면이 붙을 때마다 다시 받아 요청이 끝없이 돈다. 요청은 각 블록이 한다 */
export function useWeatherScene(): WeatherScene {
  const { data: sceneInput } = useQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.scene,
    enabled: false,
  });
  return getWeatherScene(sceneInput ?? DEFAULT_SCENE_INPUT);
}
