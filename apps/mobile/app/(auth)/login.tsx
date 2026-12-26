import { AuthLinkRow } from '@src/features/identity/auth/components/auth-link-row';
import { LoginHero } from '@src/features/identity/auth/components/login-hero';
import { SocialLoginButtons } from '@src/features/identity/auth/components/social-login-buttons';
import { getLegalUrl, type LegalDocument } from '@src/shared/constants/legal-urls';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useOpenInAppBrowser } from '@src/shared/hooks/use-open-in-app-browser';
import { Trans, useTranslation } from '@src/shared/i18n';
import { useLanguage } from '@src/shared/providers/language-provider';
import { Spacing, Text, TextButton } from '@src/shared/ui';
import { useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import type { ReactNode } from 'react';

/**
 * 첫 화면의 실타래가 스플래시와 같은 자리에 있어 겹쳐 흐려질 까닭이 없다. Android 기본값(0.4초 동안 흐려짐)이면
 * 고양이가 나타나고 실이 풀리는 모습이 스플래시에 가린다(iOS는 원래 바로 없앤다). 다음 프레임에 내려야 그려진 첫 화면이 아래에 있다
 */
function hideSplashAtOnce() {
  SplashScreen.setOptions({ duration: 0 });
  requestAnimationFrame(() => SplashScreen.hide());
}

export default function LoginScreen() {
  const router = useRouter();
  const pushOnce = useNavigationTap(router.push);
  const { t } = useTranslation(['auth', 'invite']);

  return (
    <LoginHero onReady={hideSplashAtOnce}>
      <SocialLoginButtons />

      <Spacing size={12} />

      <AuthLinkRow>
        <TextButton onPress={() => pushOnce('/email-login')} testID="login-email-entry">
          {t('login.emailLogin')}
        </TextButton>
        <TextButton onPress={() => pushOnce('/sign-up')}>{t('login.signUp')}</TextButton>
        {/* iOS는 설치 전 링크의 코드를 넘길 수 없어 웹에서 본 코드를 여기서 입력한다 */}
        <TextButton onPress={() => pushOnce('/invite')}>
          {t('invite:entry.inviteCodeShort')}
        </TextButton>
      </AuthLinkRow>

      <Spacing size={12} />

      {/* 소셜 가입은 약관 화면 없이 이어져 동의 내용을 같은 화면에서 보여 준다 */}
      <Text size="e1" color="muted" align="center">
        <Trans
          t={t}
          i18nKey="login.legal"
          components={{
            terms: <LegalLink document="terms" />,
            privacy: <LegalLink document="privacy" />,
          }}
        />
      </Text>
    </LoginHero>
  );
}

/** `<Trans>`가 링크 글자를 children으로 넣는다 */
function LegalLink({ document, children }: { document: LegalDocument; children?: ReactNode }) {
  const openUrl = useOpenInAppBrowser();
  const { resolvedLanguage } = useLanguage();

  return (
    <Text
      size="e1"
      color="muted"
      underline
      accessibilityRole="link"
      onPress={() => openUrl(getLegalUrl(document, resolvedLanguage))}
    >
      {children}
    </Text>
  );
}
