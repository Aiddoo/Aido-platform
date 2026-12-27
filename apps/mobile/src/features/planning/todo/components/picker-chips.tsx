import { useHaptics } from '@src/bootstrap/providers/di-context';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { getTouchTargetInset, isShortWindow, SheetChipRow } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { TagGroup } from 'heroui-native';
import type { ComponentProps } from 'react';

/** heroui `TagGroup` lg의 높이(글줄 21 + 위아래 6씩) */
const CHIP_HEIGHT = 33;
/** 가로는 글자 폭이라 옆 칩과 겹치지 않게 위아래만 넓힌다 */
export const PICKER_CHIP_HIT_SLOP = {
  top: getTouchTargetInset(CHIP_HEIGHT),
  bottom: getTouchTargetInset(CHIP_HEIGHT),
};

type PickerChipsProps = Pick<
  ComponentProps<typeof TagGroup>,
  'selectedKeys' | 'accessibilityLabel' | 'children'
>;

/** 고르기 시트의 알약 줄. 낮은 창에서는 바퀴와 달력이 밀려나지 않게 한 줄로 민다 */
export function PickerChips({ selectedKeys, accessibilityLabel, children }: PickerChipsProps) {
  const isSingleRow = isShortWindow(useAppWindow());
  const list = (
    <TagGroup.List
      accessibilityLabel={accessibilityLabel}
      // 한 줄일 때는 터치 여백(6)이 가로 줄 위아래로 잘리지 않게 줄 높이에 넣는다
      className={cn(isSingleRow && 'flex-nowrap py-1.5')}
    >
      {children}
    </TagGroup.List>
  );

  return (
    <TagGroup size="lg" selectedKeys={selectedKeys}>
      {isSingleRow ? <SheetChipRow>{list}</SheetChipRow> : list}
    </TagGroup>
  );
}

interface PickerChipsItemProps extends Omit<ComponentProps<typeof TagGroup.Item>, 'children'> {
  label: string;
}

/** 누르면 바로 정해지는 알약. 여러 개를 켜고 끄는 줄에서는 `role="checkbox"`다 */
function PickerChipsItem({ label, onPress, ...props }: PickerChipsItemProps) {
  const haptics = useHaptics();

  return (
    <TagGroup.Item
      hitSlop={PICKER_CHIP_HIT_SLOP}
      role="radio"
      onPress={(event) => {
        haptics.selection();
        onPress?.(event);
      }}
      {...props}
    >
      <TagGroup.ItemLabel className="tabular-nums">{label}</TagGroup.ItemLabel>
    </TagGroup.Item>
  );
}
PickerChips.Item = PickerChipsItem;
