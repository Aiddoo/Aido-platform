import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { cn } from '@src/shared/utils/cn';
import { Menu } from 'heroui-native';
import type { ComponentProps } from 'react';

import type { StyledIcon } from '../icon/create-styled-icon';

const MENU_ICON_SIZE = 18;

interface MenuActionItemProps extends Omit<ComponentProps<typeof Menu.Item>, 'children'> {
  Icon: StyledIcon;
  title: string;
}

export function MenuActionItem({ Icon, title, variant, ...itemProps }: MenuActionItemProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(MENU_ICON_SIZE);
  const isDanger = variant === 'danger';

  return (
    <Menu.Item variant={variant} {...itemProps}>
      <Icon
        width={iconSize}
        height={iconSize}
        colorClassName={cn(isDanger ? 'text-danger-soft-foreground' : 'text-accent')}
      />
      <Menu.ItemTitle lineBreakStrategyIOS="hangul-word">{title}</Menu.ItemTitle>
    </Menu.Item>
  );
}
