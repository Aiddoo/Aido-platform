import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { Menu, PressableFeedback, Spinner } from 'heroui-native';
import { useState } from 'react';

import { Box } from '../box/box';
import { ArrowRightIcon } from '../icon/icons';
import { MenuContent } from '../menu-content/menu-content';
import { Text } from '../text/text';

const MENU_WIDTH = 208;
const ARROW_SIZE = 13;

interface SortOption<T extends string> {
  value: T;
  label: string;
}

interface SortMenuProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  /** 메뉴에 놓이는 차례 */
  options: readonly SortOption<T>[];
  /** 지금 고른 정렬 이름을 넣어 "정렬, 최신순"처럼 읽을 말 */
  getAccessibilityLabel: (label: string) => string;
  /** 고른 정렬을 받는 동안. 화살표 자리에 도는 표시를 두고 다시 누르지 못한다 */
  isPending?: boolean;
}

/** 목록 머리 끝의 정렬 고르기. 이미 고른 것을 다시 누르면 `onChange`를 부르지 않는다 */
export function SortMenu<T extends string>({
  value,
  onChange,
  options,
  getAccessibilityLabel,
  isPending = false,
}: SortMenuProps<T>) {
  const fontScaledSize = useFontScaledSize();
  const [isOpen, setIsOpen] = useState(false);
  const arrowSize = fontScaledSize(ARROW_SIZE);
  const currentLabel = options.find((option) => option.value === value)?.label ?? '';

  return (
    <Menu isOpen={isOpen} onOpenChange={setIsOpen}>
      <Menu.Trigger asChild>
        <PressableFeedback
          className="min-h-11 flex-row items-center gap-1 ps-3"
          isDisabled={isPending}
          accessibilityRole="button"
          accessibilityLabel={getAccessibilityLabel(currentLabel)}
          accessibilityState={{ expanded: isOpen, busy: isPending, disabled: isPending }}
        >
          <Text size="b4" color="muted">
            {currentLabel}
          </Text>
          {isPending ? (
            <Spinner size="sm" />
          ) : (
            <Box className="rotate-90">
              <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName="text-muted" />
            </Box>
          )}
        </PressableFeedback>
      </Menu.Trigger>
      <MenuContent width={MENU_WIDTH}>
        <Menu.Group
          selectionMode="single"
          selectedKeys={new Set([value])}
          onSelectionChange={(selectedKeys) => {
            const next = options.find((option) => selectedKeys.has(option.value));
            if (next != null && next.value !== value) {
              onChange(next.value);
            }
          }}
          shouldCloseOnSelect
        >
          {options.map((option) => (
            <Menu.Item key={option.value} id={option.value}>
              <Menu.ItemIndicator />
              <Menu.ItemTitle>{option.label}</Menu.ItemTitle>
            </Menu.Item>
          ))}
        </Menu.Group>
      </MenuContent>
    </Menu>
  );
}
