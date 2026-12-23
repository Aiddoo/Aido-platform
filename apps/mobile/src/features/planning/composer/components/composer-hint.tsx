import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { useTranslation } from '@src/shared/i18n';
import { Box, CalendarIcon, MicIcon } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

interface ComposerHintProps extends Omit<
  ComponentProps<typeof CoachmarkPopover>,
  'placement' | 'isPassThrough' | 'children'
> {
  /** 말풍선 꼬리가 가리킬 가로 자리 */
  anchorClassName: string;
}

/** 작성 창의 첫 안내. 폼 맨 위에 높이 없이 놓여 말풍선이 시트 위 빈 자리에 뜨고 제목 칸과 칩을 가리지 않는다 */
function ComposerHint({ anchorClassName, ...props }: ComposerHintProps) {
  return (
    <CoachmarkPopover placement="top" isPassThrough {...props}>
      {/* 자리를 차지하지 않아 폼 간격이 그대로다. Android가 빈 View를 합치면 말풍선이 자리를 잴 수 없다 */}
      <Box
        collapsable={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className={cn('absolute top-0', anchorClassName)}
      />
    </CoachmarkPopover>
  );
}

type NamedHintProps = Pick<ComposerHintProps, 'isEnabled' | 'isDismissed'>;

/** 제목에 쓴 날짜·시각·반복을 읽는다는 안내 */
export function TitleScheduleHint(props: NamedHintProps) {
  const { t } = useTranslation('todo');

  return (
    <ComposerHint
      kind="todo-title-schedule"
      title={t('coach.titleSchedule.title')}
      description={t('coach.titleSchedule.description')}
      Icon={CalendarIcon}
      align="start"
      anchorClassName="inset-x-0"
      {...props}
    />
  );
}

/** 말로도 만들 수 있다는 안내. 꼬리가 아래 줄 끝 마이크 바로 위에 온다 */
export function QuickVoiceHint(props: NamedHintProps) {
  const { t } = useTranslation('voice');

  return (
    <ComposerHint
      kind="voice-quick-start"
      description={t('coach.quickStart')}
      Icon={MicIcon}
      align="end"
      anchorClassName="right-0 w-11"
      {...props}
    />
  );
}
