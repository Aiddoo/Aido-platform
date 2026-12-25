import { useTranslation } from '@src/shared/i18n';
import { Button, ReadableContent, Result, SafeAreaScrollView, Spacing } from '@src/shared/ui';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use } from 'react';

interface WeatherLocationPromptProps {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}

/** 시스템 위치 창 앞 화면이라 창을 건너뛰는 버튼을 두지 않는다(App Store 5.1.1). 나가는 길은 헤더 뒤로 가기다 */
export function WeatherLocationPrompt({
  title,
  description,
  actionLabel,
  onAction,
}: WeatherLocationPromptProps) {
  // 날씨 화면의 헤더는 투명해 내용이 화면 맨 위에서 시작한다
  const headerHeight = use(HeaderHeightContext) ?? 0;

  return (
    <SafeAreaScrollView className="flex-1 bg-background">
      <ReadableContent>
        <Spacing size={headerHeight} />
        <Result
          title={title}
          description={description}
          button={<Button onPress={onAction}>{actionLabel}</Button>}
        />
      </ReadableContent>
    </SafeAreaScrollView>
  );
}

interface AskProps {
  onContinue: () => void;
}

function WeatherLocationPromptAsk({ onContinue }: AskProps) {
  const { t } = useTranslation('weather');

  return (
    <WeatherLocationPrompt
      title={t('locationPrompt.title')}
      description={t('locationPrompt.description')}
      actionLabel={t('locationPrompt.continue')}
      onAction={onContinue}
    />
  );
}
WeatherLocationPrompt.Ask = WeatherLocationPromptAsk;

interface DeniedProps {
  onOpenSettings: () => void;
}

function WeatherLocationPromptDenied({ onOpenSettings }: DeniedProps) {
  const { t } = useTranslation('weather');

  return (
    <WeatherLocationPrompt
      title={t('locationPrompt.deniedTitle')}
      description={t('locationPrompt.deniedDescription')}
      actionLabel={t('locationPrompt.openSettings')}
      onAction={onOpenSettings}
    />
  );
}
WeatherLocationPrompt.Denied = WeatherLocationPromptDenied;
