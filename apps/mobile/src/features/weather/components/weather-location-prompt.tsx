import { useTranslation } from '@src/shared/i18n';
import {
  ReadableContent,
  Result,
  SafeAreaScrollView,
  Spacing,
  LocationIllustration,
} from '@src/shared/ui';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use } from 'react';

import type { WeatherLocationStatus } from '../domains/location-reading.model';

type PromptStatus = Extract<WeatherLocationStatus['status'], 'needsPermission' | 'denied'>;

const COPY_KEYS = {
  needsPermission: {
    title: 'locationPrompt.title',
    description: 'locationPrompt.description',
    action: 'locationPrompt.continue',
  },
  denied: {
    title: 'locationPrompt.deniedTitle',
    description: 'locationPrompt.deniedDescription',
    action: 'locationPrompt.openSettings',
  },
} as const satisfies Record<PromptStatus, Record<'title' | 'description' | 'action', string>>;

interface WeatherLocationPromptProps {
  status: PromptStatus;
  onPress: () => void;
}

/** 시스템 위치 창 앞 화면이라 창을 건너뛰는 버튼을 두지 않는다(App Store 5.1.1). 나가는 길은 헤더 뒤로 가기다 */
export function WeatherLocationPrompt({ status, onPress }: WeatherLocationPromptProps) {
  const { t } = useTranslation('weather');
  // 날씨 화면의 헤더는 투명해 내용이 화면 맨 위에서 시작한다
  const headerHeight = use(HeaderHeightContext) ?? 0;
  const copy = COPY_KEYS[status];

  return (
    <SafeAreaScrollView className="flex-1 bg-background">
      <ReadableContent>
        <Spacing size={headerHeight} />
        <Result
          icon={<LocationIllustration />}
          title={t(copy.title)}
          description={t(copy.description)}
          button={<Result.Button onPress={onPress}>{t(copy.action)}</Result.Button>}
        />
      </ReadableContent>
    </SafeAreaScrollView>
  );
}
