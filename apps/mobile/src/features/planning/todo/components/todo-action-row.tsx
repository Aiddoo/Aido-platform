import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { ArrowRightIcon, type DuotoneIcon, ListRow } from '@src/shared/ui';
import { PressableFeedback } from 'heroui-native';
import type { ComponentProps } from 'react';

const ACTION_ICON_SIZE = 24;
const ARROW_ICON_SIZE = 18;

interface TodoActionRowProps extends Pick<
  ComponentProps<typeof PressableFeedback>,
  'onPress' | 'isDisabled' | 'testID'
> {
  Icon: DuotoneIcon;
  label: string;
  /** 지우는 줄만 빨갛다 */
  isDanger?: boolean;
  hasArrow?: boolean;
}

export function TodoActionRow({
  Icon,
  label,
  isDanger = false,
  hasArrow = false,
  ...pressableProps
}: TodoActionRowProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ACTION_ICON_SIZE);
  const arrowSize = fontScaledSize(ARROW_ICON_SIZE);

  return (
    <PressableFeedback accessibilityRole="button" {...pressableProps}>
      <ListRow
        horizontalPadding="medium"
        verticalPadding="medium"
        left={
          <Icon
            width={iconSize}
            height={iconSize}
            {...(isDanger
              ? { colorClassName: 'text-error', faceColorClassName: 'text-error/20' }
              : { colorClassName: 'text-gray-9' })}
          />
        }
        contents={
          <ListRow.Texts
            type="1RowTypeA"
            top={label}
            topProps={isDanger ? { size: 'b2', tone: 'danger' } : { size: 'b2' }}
          />
        }
        right={
          hasArrow ? (
            <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName="text-gray-6" />
          ) : undefined
        }
      />
    </PressableFeedback>
  );
}
