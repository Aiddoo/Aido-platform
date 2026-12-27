import { Box } from '../box/box';
import type { BoxProps } from '../box/box.types';
import { useGridCell } from './grid';

// RN(Yoga)에는 `calc(50% - 5px)`가 없어 `width: 50%` 칸에 열 간격을 더하면 한 줄을 넘친다. 칸 폭은 퍼센트 그대로 두고 열 간격은 좌우 padding으로 만든다
// 열 k의 칸은 paddingLeft = g·k/c, paddingRight = g·(c−k−1)/c 이고 이웃한 칸 사이 간격은 늘 g다
export function GridItem({ style, ...props }: BoxProps) {
  const { columns, columnIndex, gap } = useGridCell();
  const width: `${number}%` = `${100 / columns}%`;

  if (gap === 0) {
    return <Box style={[{ width }, style]} {...props} />;
  }

  // 바깥 칸이 퍼센트 폭과 간격 padding을 갖고, 배경·테두리 같은 스타일은 간격 안쪽 칸에만 준다
  return (
    <Box
      style={{
        width,
        paddingLeft: (gap * columnIndex) / columns,
        paddingRight: (gap * (columns - columnIndex - 1)) / columns,
      }}
    >
      <Box style={[{ flexGrow: 1 }, style]} {...props} />
    </Box>
  );
}
