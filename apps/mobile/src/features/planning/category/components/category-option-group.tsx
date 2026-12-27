import { useAppWindow } from '@src/shared/hooks/use-app-window';
import {
  Box,
  findChipRevealScrollX,
  Grid,
  GridItem,
  isShortWindow,
  SheetChipRow,
} from '@src/shared/ui';
import { RadioGroup } from 'heroui-native';
import {
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
} from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const COLUMN_COUNT = 6;
const OPTION_GAP_PT = 8;
/** 한 줄로 밀 때의 칸 폭 */
const OPTION_WIDTH_PT = 48;

interface CategoryOptionGroupProps<TValue extends string> extends Omit<
  ComponentProps<typeof RadioGroup>,
  'children' | 'value' | 'onValueChange'
> {
  options: readonly TValue[];
  /** 아직 고르지 않았으면 null이다 */
  value: string | null;
  onChange: (value: TValue) => void;
  /** 칸 하나 */
  children: (option: TValue, index: number) => ReactNode;
  /** 맨 뒤 칸. `options`에 없는 값을 골랐으면 이 칸이 고른 칸이다 */
  otherOption?: ReactNode;
}

/** 그림과 색이 함께 쓰는 고르기 칸. 여섯 칸씩 놓고, 낮은 창은 키보드 위에 두 줄이 들어가지 않아 한 줄로 민다 */
export function CategoryOptionGroup<TValue extends string>({
  options,
  value,
  onChange,
  children,
  otherOption,
  ...props
}: CategoryOptionGroupProps<TValue>) {
  const isSingleRow = isShortWindow(useAppWindow());
  const rowRef = useRef<ComponentRef<typeof SheetChipRow>>(null);
  const rowWidthRef = useRef(0);
  const rowScrollXRef = useRef(0);
  const optionIndex = options.findIndex((option) => option === value);
  const isOtherSelected = optionIndex === -1 && value != null && otherOption != null;
  const selectedIndex = isOtherSelected ? options.length : optionIndex;

  // 고른 칸이 줄 밖이나 끝에 걸쳐 있을 때만 다 보일 만큼 민다. 누른 칸은 줄 앞으로 끌려가지 않는다
  const revealSelectedOption = ({ animated }: { animated: boolean }) => {
    if (selectedIndex === -1 || rowWidthRef.current === 0) {
      return;
    }
    const scrollX = findChipRevealScrollX({
      chip: { x: selectedIndex * (OPTION_WIDTH_PT + OPTION_GAP_PT), width: OPTION_WIDTH_PT },
      scrollX: rowScrollXRef.current,
      rowWidth: rowWidthRef.current,
    });
    if (scrollX != null) {
      rowScrollXRef.current = scrollX;
      rowRef.current?.scrollTo({ x: scrollX, animated });
    }
  };

  const revealChangedOption = useEffectEvent(() => revealSelectedOption({ animated: true }));
  useEffect(() => {
    revealChangedOption();
  }, [selectedIndex]);

  const handleRowLayout = (event: LayoutChangeEvent) => {
    rowWidthRef.current = event.nativeEvent.layout.width;
    revealSelectedOption({ animated: false });
  };

  const handleRowScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    rowScrollXRef.current = event.nativeEvent.contentOffset.x;
  };

  const radioGroupProps = {
    ...props,
    value: value ?? '',
    onValueChange: (next: string) => {
      const option = options.find((candidate) => candidate === next);
      if (option != null) {
        onChange(option);
      }
    },
  };

  if (isSingleRow) {
    return (
      <SheetChipRow
        ref={rowRef}
        onLayout={handleRowLayout}
        onScroll={handleRowScroll}
        scrollEventThrottle={16}
      >
        <RadioGroup className="flex-row gap-2" {...radioGroupProps}>
          {options.map((option, index) => (
            <Box key={option} style={{ width: OPTION_WIDTH_PT }}>
              {children(option, index)}
            </Box>
          ))}
          {otherOption != null && <Box style={{ width: OPTION_WIDTH_PT }}>{otherOption}</Box>}
        </RadioGroup>
      </SheetChipRow>
    );
  }

  return (
    <RadioGroup {...radioGroupProps}>
      <Grid columns={COLUMN_COUNT} gap={OPTION_GAP_PT}>
        {options.map((option, index) => (
          <GridItem key={option}>{children(option, index)}</GridItem>
        ))}
        {otherOption != null && <GridItem>{otherOption}</GridItem>}
      </Grid>
    </RadioGroup>
  );
}
