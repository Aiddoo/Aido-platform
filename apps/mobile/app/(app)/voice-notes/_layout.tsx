import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { STACK_CLOSE_ICON, useStackBackToolbar, useStackScreenOptions } from '@src/shared/ui';
import { Stack } from 'expo-router';

export default function VoiceNotesLayout() {
  const { t } = useTranslation(['voiceNote', 'common']);
  const screenOptions = useStackScreenOptions({ hasContentBackground: true });
  const backToolbar = useStackBackToolbar({ fallbackHref: '/feed' });
  // 녹음 화면은 위쪽 면이 헤더까지 이어진다
  const heroColor = useResolvedColor('text-accent-hero');
  const onHeroColor = useResolvedColor('text-on-sky');
  // 화면이 뜨기 전에도 닫을 수 있게 레이아웃이 먼저 둔다. 녹음이 시작되면 화면의 툴바가 묻고 닫는 동작으로 덮는다
  const closeToolbar = useStackBackToolbar({
    fallbackHref: '/feed',
    icon: STACK_CLOSE_ICON,
    accessibilityLabel: t('common:actions.close'),
  });

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="index" options={{ title: t('list.title') }}>
        {backToolbar}
      </Stack.Screen>
      <Stack.Screen
        name="record"
        options={{
          title: t('record.title'),
          headerStyle: { backgroundColor: heroColor },
          headerTintColor: onHeroColor,
          statusBarStyle: 'light',
        }}
      >
        {closeToolbar}
      </Stack.Screen>
      <Stack.Screen name="[draftId]" options={{ title: '' }}>
        {backToolbar}
      </Stack.Screen>
    </Stack>
  );
}
