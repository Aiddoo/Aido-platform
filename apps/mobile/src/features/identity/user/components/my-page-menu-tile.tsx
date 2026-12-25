import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { ArrowRightIcon, HStack, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import {
  type MyPageMenuPathname,
  useIsMyPageMenuItemSelected,
  useMyPageMenuNavigate,
} from '../hooks/use-my-page-menu-navigation';

interface MyPageMenuTileProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'onPress'
> {
  label: string;
  pathname: MyPageMenuPathname;
  /** 이름 아래 미리 보기. 받는 중이거나 못 받아도 칸은 눌린다 */
  children: ReactNode;
}

/** 메뉴 줄 대신 두 칸으로 나란히 두는 메뉴. 고른 표시와 이동은 `MyPageMenuItem`과 같다 */
export function MyPageMenuTile({
  label,
  pathname,
  className,
  children,
  ...props
}: MyPageMenuTileProps) {
  const fontScaledSize = useFontScaledSize();
  const navigate = useMyPageMenuNavigate();
  const isSelected = useIsMyPageMenuItemSelected(pathname);

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={() => navigate(pathname)}
      className={cn('rounded-3xl p-4', isSelected ? 'bg-default' : 'bg-surface', className)}
      {...props}
    >
      <VStack gap={10}>
        <HStack align="center" justify="between" gap={4}>
          <Text size="b3" weight="bold" className="shrink">
            {label}
          </Text>
          <ArrowRightIcon
            width={fontScaledSize(18)}
            height={fontScaledSize(18)}
            colorClassName="text-muted"
          />
        </HStack>
        {children}
      </VStack>
    </PressableFeedback>
  );
}
