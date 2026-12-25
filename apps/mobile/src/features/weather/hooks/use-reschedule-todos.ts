import { useLogger } from '@src/bootstrap/providers/di-context';
import type { TodoScheduleMoveResult } from '@src/features/planning/todo/domains/todo-schedule.model';
import { type Todo, TodoPolicy } from '@src/features/planning/todo/domains/todo.model';
import type { TodoMove } from '@src/features/planning/todo/queries/todo-schedules.mutations';
import { useTrack } from '@src/shared/analytics';
import { getErrorMessage } from '@src/shared/errors';
import { findErrorCodeMessage } from '@src/shared/errors/error-code-message';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTranslation } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';

import { WEATHER_LOG_EVENT } from '../constants/weather-log-events';
import type { ScheduleChange } from '../domains/schedule-change.model';
import {
  useRescheduleTodosMutationOptions,
  useRestoreRescheduledTodosMutationOptions,
} from '../queries/weather.mutations';
import { useWeatherRescheduleReason } from './use-weather-reschedule-params';

type RescheduleTarget = ScheduleChange & { todo: Todo };

/** 고른 할 일을 고른 시각으로 옮기고, 옮긴 수·못 옮긴 수와 되돌리기를 알린다. 옮긴 수를 돌려주고 실패하면 0이다 */
export function useRescheduleTodos() {
  const { t } = useTranslation(['weather', 'common']);
  const toast = useAppToast();
  const logger = useLogger();
  const { trackEvent } = useTrack();
  const { timezone } = useDateFormatContext();
  const [reason] = useWeatherRescheduleReason();
  // 시트가 닫힌 뒤 토스트에서 되돌려도 끝까지 가도록 결과를 콜백 대신 Promise로 기다린다
  const { mutateAsync: moveTodos } = useMutation(useRescheduleTodosMutationOptions());
  const { mutateAsync: restoreTodos } = useMutation(useRestoreRescheduledTodosMutationOptions());

  const undo = async (moves: readonly TodoMove[]) => {
    const { length: movedCount } = await restoreTodos({ moves });
    // 모두 그사이 다시 고친 할 일이면 되돌릴 수 없다고 mutation이 이미 알렸다
    if (movedCount === 0) {
      return;
    }
    const skippedCount = moves.length - movedCount;
    trackEvent('weather_reschedule_undone', { moved_count: movedCount, reason });
    toast.success(
      skippedCount === 0
        ? t('weather:reschedule.undone')
        : t('weather:reschedule.undonePartly', { movedCount, skippedCount }),
    );
  };

  return async (targets: readonly RescheduleTarget[]): Promise<number> => {
    const moves = targets.map(({ todo, startsAt }): TodoMove => ({
      before: todo,
      after: TodoPolicy.withTimeMovedTo(todo, { startsAt, timezone }),
    }));
    // 요청이 실패한 것은 mutation이 이미 알렸다
    const result = await moveTodos({ moves }).catch(() => null);
    if (result == null) {
      return 0;
    }
    const { moved, skipped } = result;
    const movedCount = moved.length;
    const skippedCount = skipped.length;
    if (movedCount === 0) {
      toast.error(findSkippedMessage(skipped) ?? t('weather:reschedule.todoNotFound'));
      return 0;
    }
    trackEvent('weather_reschedule_applied', { moved_count: movedCount, reason });
    toast.success(
      skippedCount === 0
        ? t('weather:reschedule.moved', { count: movedCount })
        : t('weather:reschedule.movedPartly', { movedCount, skippedCount }),
      {
        description: findSkippedMessage(skipped),
        action: {
          label: t('common:actions.undo'),
          onPress: () => {
            undo(moved).catch((error) =>
              logger.warn(WEATHER_LOG_EVENT.RESCHEDULE_UNDO_FAILED, {
                error: getErrorMessage(error),
              }),
            );
          },
        },
      },
    );
    return movedCount;
  };
}

/** 여러 개를 못 옮겨도 까닭은 첫 번째 하나만 보인다. 문구가 없는 코드면 수만 알린다 */
function findSkippedMessage([first]: TodoScheduleMoveResult['skipped']): string | undefined {
  return first == null ? undefined : (findErrorCodeMessage(first.code) ?? undefined);
}
