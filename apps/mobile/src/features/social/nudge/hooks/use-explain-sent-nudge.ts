import { getCachedPreference } from '@src/features/identity/preference/queries/preference-cache';
import { selectTimeFormat } from '@src/features/identity/preference/queries/preference.queries';
import { getNowInstant } from '@src/shared/date/clock';
import type { NudgeAvailability } from '@src/shared/domains/nudge-availability.model';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useAppToast } from '@src/shared/ui';
import { useQueryClient } from '@tanstack/react-query';

import { formatSentNudgeMessage } from '../utils/nudge-button.view-model';

/** 이미 보낸 콕을 누르면 언제 다시 보낼 수 있는지 한 줄로 알린다 */
export function useExplainSentNudge() {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const dateFormatContext = useDateFormatContext();

  return (availability: NudgeAvailability) => {
    toast.toast(
      formatSentNudgeMessage(availability, {
        now: getNowInstant(),
        timeFormat: selectTimeFormat(getCachedPreference(queryClient)),
        dateFormatContext,
      }),
    );
  };
}
