import {
  hasDisallowedPasswordCharacter,
  PASSWORD_ALLOWED_SYMBOLS,
  PASSWORD_RULES,
} from '@aido/api/vocabulary';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { CheckIcon, HStack, InfoIcon, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';

import { getPasswordRuleChecks } from '../utils/password-rules.view-model';

export interface PasswordStrengthIndicatorProps {
  password: string;
}

export function PasswordStrengthIndicator({ password }: PasswordStrengthIndicatorProps) {
  const { t } = useTranslation('auth');
  const ruleChecks = getPasswordRuleChecks(password);

  return (
    <VStack gap={8}>
      {/* 영어처럼 긴 규칙은 화면 밖으로 잘리지 않고 다음 줄로 넘어간다 */}
      <HStack align="center" className="flex-wrap gap-x-4 gap-y-1">
        <RuleItem isSatisfied={ruleChecks.hasLetter} label={t('passwordRules.hasLetter')} />
        <RuleItem isSatisfied={ruleChecks.hasNumber} label={t('passwordRules.hasNumber')} />
        <RuleItem
          isSatisfied={ruleChecks.hasMinLength}
          label={t('passwordRules.minLength', { count: PASSWORD_RULES.MIN_LENGTH })}
        />
      </HStack>
      {/* 세 규칙이 모두 채워져도 다음 버튼이 꺼져 있는 유일한 경우라 이유를 따로 보인다 */}
      {hasDisallowedPasswordCharacter(password) && <DisallowedCharacterNotice />}
    </VStack>
  );
}

function RuleItem({ isSatisfied, label }: { isSatisfied: boolean; label: string }) {
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={4} className="items-center">
      <CheckIcon
        colorClassName={cn('text-outline', isSatisfied && 'text-foreground')}
        width={fontScaledSize(14)}
        height={fontScaledSize(14)}
      />
      <Text size="b4" color={isSatisfied ? 'default' : 'muted'}>
        {label}
      </Text>
    </HStack>
  );
}

function DisallowedCharacterNotice() {
  const { t } = useTranslation('auth');
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={4} align="center" accessibilityRole="alert" accessibilityLiveRegion="polite">
      <InfoIcon
        colorClassName="text-danger-soft-foreground"
        faceColorClassName="text-danger/20"
        width={fontScaledSize(14)}
        height={fontScaledSize(14)}
      />
      <Text size="b4" color="danger" className="flex-1">
        {t('passwordRules.disallowedCharacter', { symbols: PASSWORD_ALLOWED_SYMBOLS })}
      </Text>
    </HStack>
  );
}
