import { createContext, type ReactNode, use } from 'react';

import { Box } from '../box/box';

const SheetDecorationContext = createContext<ReactNode>(null);

interface SheetDecorationProviderProps {
  decoration: ReactNode;
  children: ReactNode;
}

/** 시트에 앉는 고양이는 회원이 고른 고양이인데 `shared/ui`는 회원을 모른다. 앱이 한 번 채운다 */
export function SheetDecorationProvider({ decoration, children }: SheetDecorationProviderProps) {
  return <SheetDecorationContext value={decoration}>{children}</SheetDecorationContext>;
}

/** 묻는 시트의 맨 위. 시트 밖으로 나간 그림은 네이티브 시트가 잘라 안에 앉힌다 */
export function BottomSheetDecoration() {
  const decoration = use(SheetDecorationContext);

  return decoration == null ? null : <Box className="items-center">{decoration}</Box>;
}
