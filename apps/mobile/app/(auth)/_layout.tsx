import { ANIMATION } from '@src/shared/constants/animation';
import { useStackScreenOptions } from '@src/shared/ui';
import { Stack } from 'expo-router';
import { useResolveClassNames } from 'uniwind';

export default function AuthLayout() {
  const screenOptions = useStackScreenOptions();
  const { backgroundColor } = useResolveClassNames('bg-background');

  return (
    <Stack
      screenOptions={{
        ...screenOptions,
        // 로그인 첫 화면은 전체 화면 그림이라 헤더를 숨기고 입력 화면만 아래에서 켠다
        headerShown: false,
        title: '',
        animation: process.env.EXPO_OS === 'ios' ? 'default' : 'fade_from_bottom',
        animationDuration: ANIMATION.durationMs.normal,
        contentStyle: { backgroundColor },
      }}
    >
      {/* 첫 화면은 위쪽이 주황이라 상태 바 글자가 늘 밝다 */}
      <Stack.Screen name="login" options={{ statusBarStyle: 'light' }} />
      <Stack.Screen name="email-login" options={{ headerShown: true }} />
      <Stack.Screen name="forgot-password" options={{ headerShown: true }} />
      <Stack.Screen name="sign-up" options={{ headerShown: true }} />
      <Stack.Screen name="verify-email" options={{ headerShown: true }} />
    </Stack>
  );
}
