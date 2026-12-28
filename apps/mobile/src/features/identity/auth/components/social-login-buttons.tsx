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

import type { OAuthProviderSlug } from '../domains/oauth.model';
import { useSocialLoginMutationOptions } from '../queries/auth.mutations';
import { getOAuthProviderLabelKey } from '../utils/oauth-provider.view-model';

export function SocialLoginButtons() {
  const { t } = useTranslation(['auth']);
  const fontScaledSize = useFontScaledSize();
  const login = useMutation(useSocialLoginMutationOptions());
  const loginProps = (provider: OAuthProviderSlug) => ({
    onPress: () => login.mutate(provider),
    isLoading: login.isPending && login.variables === provider,
    isDisabled: login.isPending,
  });

  return (
    <VStack gap={8}>
      {process.env.EXPO_OS === 'ios' && (
        <SocialLoginButton
          icon={
            <AppleIcon
              width={fontScaledSize(20)}
              height={fontScaledSize(20)}
              colorClassName="text-background"
            />
          }
          label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('APPLE')) })}
          {...loginProps('apple')}
          className="bg-apple-button"
          labelClassName="text-background"
        />
      )}
      <SocialLoginButton
        icon={<KakaoIcon width={fontScaledSize(20)} height={fontScaledSize(20)} />}
        label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('KAKAO')) })}
        {...loginProps('kakao')}
        className="bg-kakao"
        labelClassName="text-kakao-foreground"
      />
      <SocialLoginButton
        icon={<GoogleIcon width={fontScaledSize(20)} height={fontScaledSize(20)} />}
        label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('GOOGLE')) })}
        {...loginProps('google')}
        className="border border-separator bg-background"
      />
      <SocialLoginButton
        icon={
          <NaverIcon
            width={fontScaledSize(16)}
            height={fontScaledSize(16)}
            colorClassName="text-naver-foreground"
          />
        }
        label={t('login.continueWith', { provider: t(getOAuthProviderLabelKey('NAVER')) })}
        {...loginProps('naver')}
        className="bg-naver"
        labelClassName="text-naver-foreground"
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
