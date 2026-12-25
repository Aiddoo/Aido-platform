import { Children, createContext, isValidElement, use } from 'react';

import { HStack } from '../h-stack/h-stack';
import type { GridProps } from './grid.types';

/** 이 칸이 놓인 자리. GridItem이 열 간격을 좌우 padding으로 나눠 갖는다 */
const GridCellContext = createContext({ columns: 1, columnIndex: 0, gap: 0 });

export function useGridCell() {
  return use(GridCellContext);
}

export function Grid({ columns = 1, gap = 0, style, children, ...props }: GridProps) {
  // 열 간격을 flex gap으로 주면 50% 칸 두 개가 한 줄을 넘쳐 줄바꿈된다. 행 간격만 주고 열 간격은 GridItem이 만든다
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
