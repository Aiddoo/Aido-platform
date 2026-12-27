import type { NudgeAvailabilityState } from '@src/shared/domains/nudge-availability.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { Button, CheckIcon, PawIcon, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

const PAW_ICON_SIZE = 16;
const CHECK_ICON_SIZE = 15;

interface RemindNudgeButtonProps extends Omit<
  ComponentProps<typeof Button>,
  'children' | 'size' | 'variant'
> {
  /** 콕을 받을 사람 */
  name: string;
  state: NudgeAvailabilityState;
}

/** 사람 줄 끝의 콕 알약. 보낸 뒤에도 눌려 언제 다시 보낼 수 있는지 물을 수 있다 */
export function RemindNudgeButton({ name, state, className, ...props }: RemindNudgeButtonProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const isSent = state === 'SENT';
  const Icon = isSent ? CheckIcon : PawIcon;
  const iconSize = fontScaledSize(isSent ? CHECK_ICON_SIZE : PAW_ICON_SIZE);

  return (
    <Button
      size="sm"
      variant={isSent ? 'tertiary' : 'secondary'}
      accessibilityLabel={t(`remindNudge.label.${state}`, { name })}
      className={cn(isSent && 'bg-transparent', className)}
      {...props}
    >
      <Icon
        width={iconSize}
        height={iconSize}
        colorClassName={cn('text-accent-soft-foreground', isSent && 'text-muted')}
      />
      {/* heroui 라벨에는 앱 크기와 글자색을 함께 줄 수 없어 우리 글자를 쓴다 */}
      <Text size="b3" weight="bold" color={isSent ? 'muted' : 'accent'}>
        {t(isSent ? 'remindNudge.sent' : 'remindNudge.send')}
      </Text>
    </Button>
  );
}
