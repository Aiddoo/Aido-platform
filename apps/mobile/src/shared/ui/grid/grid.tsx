import { Children, createContext, isValidElement, use } from 'react';

import { Box } from '../box/box';
import type { BoxProps } from '../box/box.types';
import { HStack } from '../h-stack/h-stack';
import type { GridProps } from './grid.types';

/** 이 칸이 놓인 자리. Grid.Item이 열 간격을 좌우 padding으로 나눠 갖는다 */
const GridCellContext = createContext({ columns: 1, columnIndex: 0, gap: 0 });

export function Grid({ columns = 1, gap = 0, style, children, ...props }: GridProps) {
  // 열 간격을 flex gap으로 주면 50% 칸 두 개가 한 줄을 넘쳐 줄바꿈된다. 행 간격만 주고 열 간격은 Grid.Item이 만든다
  return (
    <HStack wrap="wrap" style={[{ rowGap: gap }, style]} {...props}>
      {Children.toArray(children).map((cell, index) => (
        <GridCellContext
          key={isValidElement(cell) && cell.key != null ? cell.key : index}
          value={{ columns, columnIndex: index % columns, gap }}
        >
          {cell}
        </GridCellContext>
      ))}
    </HStack>
  );
}

// RN(Yoga)에는 `calc(50% - 5px)`가 없어 `width: 50%` 칸에 열 간격을 더하면 한 줄을 넘친다. 칸 폭은 퍼센트 그대로 두고 열 간격은 좌우 padding으로 만든다
// 열 k의 칸은 paddingLeft = g·k/c, paddingRight = g·(c−k−1)/c 이고 이웃한 칸 사이 간격은 늘 g다
function GridItem({ style, ...props }: BoxProps) {
  const { columns, columnIndex, gap } = use(GridCellContext);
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
Grid.Item = GridItem;
