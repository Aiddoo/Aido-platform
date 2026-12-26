import { useWeatherApi } from '@src/bootstrap/providers/di-context';
import {
  useRestoreTodoSchedulesMutationOptions,
  useUpdateTodoSchedulesMutationOptions,
} from '@src/features/planning/todo/queries/todo-schedules.mutations';
import { unwrap } from '@src/shared/errors';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';

import { type Coordinates } from '../domains/location-reading.model';
import { invalidateWeatherReports, setWeatherLocationInCache } from './weather-cache';
import { WEATHER_MUTATION_KEYS } from './weather-mutation-keys';

/** 서버에 위치가 없다고 응답했을 때(WEATHER_1902) 마지막으로 읽은 위치를 다시 등록한다. */
export function useUpdateWeatherLocationMutationOptions() {
  const weatherApi = useWeatherApi();
  const queryClient = useQueryClient();

  return mutationOptions({
    mutationKey: WEATHER_MUTATION_KEYS.updateWeatherLocation(),
    // 등록 버튼이 응답까지 돈다. 오프라인에 멈춰 두면 연결될 때까지 도니 바로 실패해 알린다
    networkMode: 'always',
    mutationFn: async (coordinates: Coordinates) =>
      unwrap(await weatherApi.updateLocation(coordinates)),
    onSuccess: (registered) => {
      setWeatherLocationInCache(queryClient, registered);
    },
    // 응답을 놓친 실패도 서버에는 위치가 바뀌었을 수 있다
    onSettled: () => invalidateWeatherReports(queryClient),
    meta: {
      errorFeedback: {
        feature: 'weather_location',
        fallbackKey: 'weather:toasts.locationUpdateFailed',
      },
    },
  });
}

/** 영향받는 할 일은 서버가 고르므로 옮긴 할 일이 브리핑에서 빠지려면 리포트도 다시 받는다 */
export function useRescheduleTodosMutationOptions() {
  const updateSchedulesOptions = useUpdateTodoSchedulesMutationOptions();
  const queryClient = useQueryClient();

  return mutationOptions({
    ...updateSchedulesOptions,
    // 다시 받기를 기다리면 시트가 늦게 닫혀 기다리지 않는다
    onSettled: (...settled) => {
      updateSchedulesOptions.onSettled?.(...settled);
      invalidateWeatherReports(queryClient);
    },
  });
}

/** 되돌린 할 일은 다시 날씨와 겹칠 수 있어 리포트도 다시 받는다 */
export function useRestoreRescheduledTodosMutationOptions() {
  const restoreSchedulesOptions = useRestoreTodoSchedulesMutationOptions();
  const queryClient = useQueryClient();

  return mutationOptions({
    ...restoreSchedulesOptions,
    onSettled: (...settled) => {
      restoreSchedulesOptions.onSettled?.(...settled);
      invalidateWeatherReports(queryClient);
    },
  });
}
