import { fireEvent, screen } from '@testing-library/react-native';

// 메뉴 항목을 누르기 전에 위치를 재는 주체는 항목을 감싼 메뉴다.
export async function layoutOpenMenu(rect: Parameters<typeof fireEvent.layout>[1]) {
  const [menu] = screen.container.queryAll(
    ({ props }) => props.role === 'menu' && typeof props.onLayout === 'function',
  );
  if (menu == null) {
    throw new Error('열린 메뉴를 찾지 못했어요');
  }
  await fireEvent.layout(menu, rect);
}

// 시트는 모달이 크기를 받은 뒤 내용을 그린다.
export async function layoutSheetRoute(root: typeof screen.container = screen.container) {
  const [host] = root.queryAll(({ props }) => typeof props.onLayout === 'function', {
    includeSelf: true,
  });
  if (host != null) {
    await fireEvent.layout(host, { width: 390, height: 844 });
  }
}
