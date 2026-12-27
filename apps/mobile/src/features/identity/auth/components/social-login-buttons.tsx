import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  AppleIcon,
  Button,
  GoogleIcon,
  HStack,
  KakaoIcon,
  NaverIcon,
  Text,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';

import { type OAuthStartProvider } from '../domains/oauth.model';
import {
  useExchangeCodeMutationOptions,
  useOpenAppleLoginMutationOptions,
  useOpenGoogleLoginMutationOptions,
  useOpenKakaoLoginMutationOptions,
  useOpenNaverLoginMutationOptions,
} from '../queries/auth.mutations';
import type { ExchangeCodeInput } from '../schemas/auth-request.schema';
import { getOAuthProviderLabelKey } from '../utils/oauth-provider.view-model';

export function SocialLoginButtons() {
  const { t } = useTranslation(['auth']);
  const fontScaledSize = useFontScaledSize();
  const exchangeCode = useMutation(useExchangeCodeMutationOptions());
  const appleLogin = useMutation(useOpenAppleLoginMutationOptions());
  const kakaoLogin = useMutation(useOpenKakaoLoginMutationOptions());
  const googleLogin = useMutation(useOpenGoogleLoginMutationOptions());
  const naverLogin = useMutation(useOpenNaverLoginMutationOptions());

  // 교환에 성공하면 인증 상태로 바뀌고 Stack.Protected가 (app)으로 보낸다.
  const exchangeOnSuccess = (provider: OAuthStartProvider) => ({
    onSuccess: (exchange: ExchangeCodeInput) => {
      exchangeCode.mutate({ ...exchange, provider });
    },
  });

  return (
    <VStack gap={8}>
      {process.env.EXPO_OS === 'ios' && (
        <SocialLoginButton
          icon={
            <AppleIcon
              width={fontScaledSize(20)}
              height={fontScaledSize(20)}
              colorClassName="text-white dark:text-black"
            />
          }
          label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('APPLE')) })}
          onPress={() => appleLogin.mutate()}
          isLoading={appleLogin.isPending}
          className="bg-apple-button"
          labelClassName="text-white dark:text-black"
        />
      )}
      <SocialLoginButton
        icon={<KakaoIcon width={fontScaledSize(20)} height={fontScaledSize(20)} />}
        label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('KAKAO')) })}
        onPress={() => kakaoLogin.mutate(undefined, exchangeOnSuccess('kakao'))}
        isLoading={kakaoLogin.isPending || exchangeCode.isPending}
        className="bg-kakao"
        labelClassName="dark:text-gray-1"
      />
      <SocialLoginButton
        icon={<GoogleIcon width={fontScaledSize(20)} height={fontScaledSize(20)} />}
        label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('GOOGLE')) })}
        onPress={() => googleLogin.mutate(undefined, exchangeOnSuccess('google'))}
        isLoading={googleLogin.isPending || exchangeCode.isPending}
        className="border border-gray-3 bg-white dark:border-gray-2 dark:bg-gray-2"
        labelClassName="dark:text-gray-9"
      />
      <SocialLoginButton
        icon={
          <NaverIcon
            width={fontScaledSize(16)}
            height={fontScaledSize(16)}
            colorClassName="text-white"
          />
        }
        label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('NAVER')) })}
        onPress={() => naverLogin.mutate(undefined, exchangeOnSuccess('naver'))}
        isLoading={naverLogin.isPending || exchangeCode.isPending}
        className="bg-naver"
        labelClassName="text-white dark:text-gray-9"
      />
    </VStack>
  );
}

interface SocialLoginButtonProps extends Omit<ComponentProps<typeof Button>, 'children'> {
  icon: ReactNode;
  label: string;
  labelClassName?: string;
}

function SocialLoginButton({
  icon,
  label,
  className,
  labelClassName,
  ...props
}: SocialLoginButtonProps) {
  return (
    // 흰 구글 버튼 위에서도 기다리는 표시가 보이게 tertiary의 글자색을 쓴다. 면은 className이 정한다
    <Button {...props} variant="tertiary" className={cn('min-h-14', className)}>
      <HStack align="center" gap={8}>
        {icon}
        <Text size="b4" weight="semibold" className={labelClassName}>
          {label}
        </Text>
      </HStack>
    </Button>
  );
}
