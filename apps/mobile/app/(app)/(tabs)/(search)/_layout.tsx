import { PaneArea, useStackScreenOptions } from '@src/shared/ui';
import { Stack } from 'expo-router';

// 이 탭 Stack에 함께 쓰는 화면을 바로 열어도 아래에 검색 화면이 깔려 뒤로 가면 검색이다
export const unstable_settings = {
  anchor: 'search/index',
};

export default function SearchTabLayout() {
  const screenOptions = useStackScreenOptions({ hasContentBackground: true });

  return (
    <PaneArea>
      <Stack screenOptions={{ ...screenOptions, title: '' }} />
    </PaneArea>
  );
}
