import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { useTranslation } from '@src/shared/i18n';
import { Box, CalendarIcon } from '@src/shared/ui';

interface TitleScheduleHintProps {
  isShown: boolean;
  /** 폼을 만지기 시작했다. 읽고 쓰러 간 것이라 안내를 끝낸다 */
  isDismissed: boolean;
}

/** 제목에 쓴 날짜·시각·반복을 읽는다는 안내. 폼 맨 위에 높이 없이 놓여 말풍선이 시트 위 빈 자리에 뜨고 제목 칸과 칩을 가리지 않는다 */
export function TitleScheduleHint({ isShown, isDismissed }: TitleScheduleHintProps) {
  const { t } = useTranslation('todo');

  return (
    <CoachmarkPopover
      kind="todo-title-schedule"
      title={t('coach.titleSchedule.title')}
      description={t('coach.titleSchedule.description')}
      Icon={CalendarIcon}
      placement="top"
      align="start"
      isEnabled={isShown}
      isPassThrough
      isDismissed={isDismissed}
    >
      {/* 자리를 차지하지 않아 폼 간격이 그대로다. Android가 빈 View를 합치면 말풍선이 자리를 잴 수 없다 */}
      <Box
        collapsable={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="absolute inset-x-0 top-0"
      />
    </CoachmarkPopover>
  );
}
