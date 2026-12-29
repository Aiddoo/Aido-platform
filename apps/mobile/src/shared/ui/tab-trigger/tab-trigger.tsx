import { cn } from '@src/shared/utils/cn';
import { Tabs } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import { HStack } from '../h-stack/h-stack';
import { Text } from '../text/text';
import { TextSkeleton } from '../text/text-skeleton';

/** heroui `Tabs.Label`은 Provider의 `textProps`를 받지 않아 기기 글자 확대를 여기서 끈다 */
export function TabLabel(props: ComponentProps<typeof Tabs.Label>) {
  return <Tabs.Label allowFontScaling={false} {...props} />;
}

/** `PillTabTrigger`를 나란히 놓는 줄. 글자가 커지거나 길어져 넘치면 옆으로 밀린다 */
export function PillTabList({ children, className, ...props }: ComponentProps<typeof Tabs.List>) {
  return (
    <Tabs.List className={cn('self-stretch bg-transparent p-0', className)} {...props}>
      <Tabs.ScrollView
        // 넘치지 않을 때는 줄이 튕기지 않게 한다
        alwaysBounceHorizontal={false}
        className="my-0 rounded-none"
        // heroui의 `padding-inline: 1px`은 왼쪽·오른쪽 값으로 바뀌어 `px-4`를 이긴다
        contentContainerClassName="gap-1 py-0 pr-4 pl-4"
      >
        {children}
      </Tabs.ScrollView>
    </Tabs.List>
  );
}

interface PillTabTriggerProps extends Omit<ComponentProps<typeof Tabs.Trigger>, 'children'> {
  children: string;
  count?: number | undefined;
}

export function PillTabTrigger({ children, count, className, ...props }: PillTabTriggerProps) {
  return (
    <Tabs.Trigger className={cn('min-h-11 p-0', className)} {...props}>
      {({ isSelected }) => (
        <Pill isSelected={isSelected}>
          <TabLabel>{children}</TabLabel>
          {count != null && (
            <Text
              size="b4"
              weight="bold"
              color={isSelected ? 'accent' : 'muted'}
              className="tabular-nums"
            >
              {count}
            </Text>
          )}
        </Pill>
      )}
    </Tabs.Trigger>
  );
}

/** 누르는 자리(44)보다 낮은 36짜리 알약. 고른 바탕을 `Tabs.Indicator` 대신 여기서 칠해 재기 전 첫 프레임에도 보인다 */
function Pill({ isSelected, children }: { isSelected: boolean; children: ReactNode }) {
  return (
    // 바탕이 나중에 붙어도 둥글게 처음부터 뷰로 둔다(Android)
    <HStack
      collapsable={false}
      align="center"
      gap={4}
      className={cn('min-h-9 rounded-full px-3.5', isSelected && 'bg-default')}
    >
      {children}
    </HStack>
  );
}

interface PillTabTriggerLoadingProps extends Omit<
  ComponentProps<typeof Tabs.Trigger>,
  'children' | 'className'
> {
  /** 글자 자리의 폭 */
  className: string;
}

function PillTabTriggerLoading({ className, ...props }: PillTabTriggerLoadingProps) {
  return (
    <Tabs.Trigger {...props} className="min-h-11 p-0">
      {({ isSelected }) => (
        <Pill isSelected={isSelected}>
          <TextSkeleton size="b3" className={className} />
        </Pill>
      )}
    </Tabs.Trigger>
  );
}
PillTabTrigger.Loading = PillTabTriggerLoading;
