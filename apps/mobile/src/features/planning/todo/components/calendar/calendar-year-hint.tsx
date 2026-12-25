import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { useTranslation } from '@src/shared/i18n';
import { Box, CalendarIcon } from '@src/shared/ui';
import { type ComponentRef, useRef } from 'react';

import { useCalendarView } from '../../hooks/use-calendar-view';

interface CalendarYearHintProps {
  /** 먼저 뜰 자동 화면이나 안내가 남았거나 피드가 움직이는 동안에는 false라 안내를 미룬다 */
  shouldShowHint?: boolean;
}

/** 월 보기를 처음 연 사람에게 년 보기를 한 번 알린다. 보기 전환 탭 위에 겹쳐 두고, 년 보기를 열면 끝난다 */
export function CalendarYearHint({ shouldShowHint = true }: CalendarYearHintProps) {
  const { t } = useTranslation('todo');
  const [view] = useCalendarView();
  const targetRef = useRef<ComponentRef<typeof Box>>(null);

  return (
    <Box ref={targetRef} collapsable={false} pointerEvents="none" className="absolute inset-0">
      <CoachmarkPopover
        kind="calendar-year"
        title={t('calendar.yearHint.title')}
        description={t('calendar.yearHint.description')}
        Icon={CalendarIcon}
        // 아래로 띄우면 방금 연 달을 가린다
        placement="top"
        align="end"
        isEnabled={view === 'month'}
        isDismissed={view === 'year'}
        shouldAutoOpen={shouldShowHint}
        dismissKey={view}
        onScreenTargetRef={targetRef}
        isPassThrough
      >
        <CoachmarkPopover.Anchor />
      </CoachmarkPopover>
    </Box>
  );
}
