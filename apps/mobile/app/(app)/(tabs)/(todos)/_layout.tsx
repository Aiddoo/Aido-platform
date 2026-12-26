import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { PaneArea, useStackScreenOptions } from '@src/shared/ui';
import { Stack } from 'expo-router';

// 이 탭 Stack에 함께 쓰는 화면을 바로 열어도 아래에 할 일 목록이 깔려 뒤로 가면 할 일 목록이다
export const unstable_settings = {
  anchor: 'feed/index',
};

export default function TodoTabLayout() {
  const screenOptions = useStackScreenOptions({ hasContentBackground: true });
  const onColorTint = useResolvedColor('text-on-sky');

  // 할 일 목록·상세 칸은 탭 사이드바를 뺀 폭으로 나눈다
  return (
    <PaneArea>
      <Stack
        screenOptions={{
          ...screenOptions,
          title: '',
        }}
      >
        {/* 할 일 목록은 헤더 밑까지 주황 바탕(`TodoDaySummary`)을 깐다 */}
        <Stack.Screen
          name="feed/index"
          options={{
            headerTransparent: true,
            headerStyle: { backgroundColor: 'transparent' },
            headerTintColor: onColorTint,
            statusBarStyle: 'light',
          }}
        />
      </Stack>
    </PaneArea>
  );
}
