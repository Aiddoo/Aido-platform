import { useQuery } from '@tanstack/react-query';

import { shouldFetchReport } from '../domains/location-reading.model';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { useWeatherLocation } from './use-weather-location';

/** 하늘은 보여 줄 날씨가 있을 때만 그린다. 받기 전과 못 받은 화면은 앱의 다른 화면과 같은 바탕이다. 요청은 각 블록이 한다 */
export function useIsWeatherSkyShown(): boolean {
  const location = useWeatherLocation();
  const { data: sky } = useQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.sky,
    enabled: false,
  });

  return shouldFetchReport(location.status) && sky != null;
}
