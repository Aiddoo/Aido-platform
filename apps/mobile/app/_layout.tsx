import { AuthGateLayout } from '@src/bootstrap/navigation/auth-gate-layout';
import { openSupportMail } from '@src/bootstrap/navigation/open-support-mail';
import { ROOT_ERROR_BOUNDARY_LOG_EVENT } from '@src/bootstrap/navigation/root-error-boundary-log-events';
import { AppProviders } from '@src/bootstrap/providers/app-providers';
import { compositionRoot } from '@src/bootstrap/providers/composition-root';
import { getErrorMessage } from '@src/shared/errors';
import { useTranslation } from '@src/shared/i18n';
import { reloadApp } from '@src/shared/infra/application/app-bundle';
import { createEnvironmentErrorReporter } from '@src/shared/infra/error-reporter/create-environment-error-reporter';
import { logger } from '@src/shared/infra/logger/global-logger';
import {
  initErrorReporting,
  wrapRootComponent,
} from '@src/shared/infra/observability/error-reporting';
import { getTouchTargetInset, ErrorIllustration } from '@src/shared/ui';

import '../global.css';
import '@src/shared/i18n/init';
import { noop } from 'es-toolkit';
import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
// oxlint-disable-next-line no-restricted-imports -- 전체 오류 화면은 Provider 밖에서도 그려져 앱 부품(글꼴·테마 훅)을 쓸 수 없다
import { Pressable, Text, View } from 'react-native';

initErrorReporting();

// 스플래시를 잡아 두지 못해도(이미 내려갔을 때 등) 앱은 그대로 뜬다
SplashScreen.preventAutoHideAsync().catch(noop);
// iOS는 켜지 않으면 스플래시가 한 번에 끊긴다. 실타래가 이어지는 로그인 첫 화면은 스스로 끈다
SplashScreen.setOptions({ fade: true });

// 루트 경계는 DI 밖에서 그려질 수 있어 같은 규칙(Sentry/console)으로 직접 만든다
const rootErrorReporter = createEnvironmentErrorReporter();
/** 문의 글자 버튼 높이(h-8). 위 버튼과 8 떨어져 위아래로 이만큼만 넓혀도 겹치지 않는다 */
const INQUIRY_BUTTON_HEIGHT_PT = 32;
const INQUIRY_HIT_SLOP = {
  top: getTouchTargetInset(INQUIRY_BUTTON_HEIGHT_PT),
  bottom: getTouchTargetInset(INQUIRY_BUTTON_HEIGHT_PT),
};

function AppBootstrapLayout() {
  return (
    <AppProviders root={compositionRoot}>
      <AuthGateLayout />
    </AppProviders>
  );
}

export default wrapRootComponent(AppBootstrapLayout);

function restartApp() {
  return reloadApp().catch((error: unknown) =>
    logger.warn(ROOT_ERROR_BOUNDARY_LOG_EVENT.RESTART_FAILED, { error: getErrorMessage(error) }),
  );
}

/** Provider·내비게이터가 없을 수 있어 RN 기본 컴포넌트와 디자인 토큰으로 `Result`·`QueryErrorFallback`과 같은 모양을 그리고, 문의는 화면 이동 대신 메일로 연다. 글자는 앱 `Text`처럼 OS 글꼴 배율을 따르지 않는다 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation('common');

  useEffect(() => {
    SplashScreen.hide();
    rootErrorReporter.captureException(error, { feature: 'root_error_boundary' });
  }, [error]);

  return (
    <View
      className="flex-1 items-center justify-center bg-background px-6"
      testID="root-error-fallback"
    >
      <View accessible={false} importantForAccessibility="no" className="mb-4">
        <ErrorIllustration />
      </View>
      <Text
        allowFontScaling={false}
        className="text-center font-bold text-b1 text-foreground"
        lineBreakStrategyIOS="hangul-word"
        textBreakStrategy="highQuality"
      >
        {t('errorBoundary.title')}
      </Text>
      <Text
        allowFontScaling={false}
        className="mt-1 text-center text-b4 text-muted"
        lineBreakStrategyIOS="hangul-word"
        textBreakStrategy="highQuality"
      >
        {t('errorBoundary.description')}
      </Text>
      <Pressable
        accessibilityRole="button"
        className="mt-5 min-h-11 min-w-32 items-center justify-center rounded-field bg-accent-soft px-5 py-1.5"
        onPress={retry}
      >
        <Text
          allowFontScaling={false}
          className="font-semibold text-b3 text-accent-soft-foreground"
        >
          {t('actions.retry')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        className="mt-2 min-h-11 min-w-32 items-center justify-center rounded-field bg-default px-5 py-1.5"
        onPress={restartApp}
      >
        <Text allowFontScaling={false} className="font-semibold text-b3 text-foreground">
          {t('errorBoundary.restart')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        className="mt-2 h-8 items-center justify-center px-3"
        hitSlop={INQUIRY_HIT_SLOP}
        onPress={openSupportMail}
      >
        <Text allowFontScaling={false} className="text-e1 text-muted">
          {t('errorBoundary.inquiry')}
        </Text>
      </Pressable>
    </View>
  );
}
