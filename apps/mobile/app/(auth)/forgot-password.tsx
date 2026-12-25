import { zodResolver } from '@hookform/resolvers/zod';
import { EmailVerificationCodeStep } from '@src/features/identity/auth/components/email-verification-code-step';
import { PasswordInput } from '@src/features/identity/auth/components/password-input';
import { PasswordStrengthIndicator } from '@src/features/identity/auth/components/password-strength-indicator';
import { RevealedField } from '@src/features/identity/auth/components/revealed-field';
import { SuggestedEmailDomainList } from '@src/features/identity/auth/components/suggested-email-domain-list';
import { findVerificationCodeFieldError } from '@src/features/identity/auth/domains/auth.error';
import { useFocusOnStepBack } from '@src/features/identity/auth/hooks/use-focus-on-step-back';
import {
  useForgotPasswordMutationOptions,
  useResetPasswordMutationOptions,
} from '@src/features/identity/auth/queries/auth.mutations';
import {
  type ForgotPasswordFormValues,
  forgotPasswordFormSchema,
} from '@src/features/identity/auth/schemas/forgot-password-form.schema';
import { useTrack } from '@src/shared/analytics';
import { ANIMATION } from '@src/shared/constants/animation';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTranslation } from '@src/shared/i18n';
import { resolveValidationMessage } from '@src/shared/i18n/validation-message';
import {
  Box,
  FormStepLayout,
  Input,
  KeyboardAdaptiveButton,
  ReadableContent,
  Spacing,
  VStack,
} from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { useNavigation, useRouter } from 'expo-router';
import { Controller, useForm, type UseFormReturn, useFormState } from 'react-hook-form';
import Animated, { FadeIn } from 'react-native-reanimated';
import { match } from 'ts-pattern';

type ForgotPasswordStepContexts = {
  email: Record<string, never>;
  verificationCode: { email: string };
  newPassword: Record<string, never>;
  newPasswordConfirm: Record<string, never>;
};

type NewPasswordStepName = 'newPassword' | 'newPasswordConfirm';
type ForgotPasswordForm = UseFormReturn<ForgotPasswordFormValues>;

/** 인증 코드 재발송 쿨다운은 인증 단계가 맡는다 */
export default function ForgotPasswordScreen() {
  const { trackEvent } = useTrack();
  const router = useRouter();
  const navigation = useNavigation();
  const replaceOnce = useSingleTap(router.replace);
  const dismissKeyboard = useDismissKeyboard();
  const stepper = useStepper<ForgotPasswordStepContexts>({
    id: 'forgot-password',
    initial: { step: 'email' },
    onStepChange: ({ step }) => trackEvent('auth_password_reset_step_viewed', { step }),
  });
  // 칸은 단계 컴포넌트가 구독해 글자를 쳐도 여기는 다시 그려지지 않는다
  const form = useForm({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: {
      email: '',
      code: '',
      newPassword: '',
      newPasswordConfirm: '',
    },
    mode: 'onChange',
  });
  // 이메일 단계의 요청과 코드 단계의 다시 보내기가 한 요청이라, 다시 보내는 중에 뒤로 와도 다음 버튼이 기다린다
  const forgotPassword = useMutation(useForgotPasswordMutationOptions());
  const requestCode = (email: string) => forgotPassword.mutateAsync({ email });
  const resetPassword = useMutation(useResetPasswordMutationOptions());

  // 재설정을 기다리는 사이 떠났으면 보던 화면을 바꾸지 않고, 돌아와 다시 쓸 수 있게 값·단계는 둔 채 제출 상태만 푼다
  const leaveToLogin = () => {
    if (navigation.isFocused()) {
      replaceOnce('/(auth)/email-login');
      return;
    }
    form.reset(form.getValues(), { keepDefaultValues: true });
  };

  const submitNewPassword = form.handleSubmit(async (values) => {
    await resetPassword.mutateAsync(values);
    leaveToLogin();
  });

  // 문구는 mutation의 meta.errorFeedback이 카탈로그로 보인다. 코드가 틀렸거나 만료됐으면 새 비밀번호를 둔 채 코드 단계로 돌아가 다시 받게 한다
  const handleResetError = (error: unknown) => {
    const fieldError = findVerificationCodeFieldError(error);
    if (fieldError != null) {
      form.setError('code', fieldError);
      stepper.history.backTo('verificationCode');
    }
  };
  // 같은 프레임의 두 번째 탭은 isSubmitting이 다음 렌더에야 켜져 여기서 막는다
  const handleResetPress = useSingleTap(() => {
    dismissKeyboard();
    submitNewPassword().catch(handleResetError);
  });

  const renderNewPassword = ({ step }: { step: NewPasswordStepName }) => (
    <NewPasswordStep
      form={form}
      step={step}
      onNext={
        step === 'newPassword' ? () => stepper.history.push('newPasswordConfirm') : handleResetPress
      }
    />
  );

  return (
    <Box className="flex-1 bg-background">
      <ReadableContent flex={1}>
        <stepper.Render
          email={({ history }) => (
            <EmailStep
              form={form}
              isRequesting={forgotPassword.isPending}
              onRequestCode={requestCode}
              onNext={(email) => history.push('verificationCode', { email })}
            />
          )}
          verificationCode={({ context: { email }, history }) => (
            <VerificationCodeStep
              form={form}
              email={email}
              isResending={forgotPassword.isPending}
              onResend={() => requestCode(email)}
              onNext={() => history.push('newPassword')}
            />
          )}
          newPassword={renderNewPassword}
          newPasswordConfirm={renderNewPassword}
        />
      </ReadableContent>
    </Box>
  );
}

interface EmailStepProps {
  form: ForgotPasswordForm;
  isRequesting: boolean;
  onRequestCode: (email: string) => Promise<unknown>;
  onNext: (email: string) => void;
}

function EmailStep({ form, isRequesting, onRequestCode, onNext }: EmailStepProps) {
  const { t } = useTranslation('auth');
  const { control } = form;
  const formState = useFormState({ control, name: 'email' });

  const emailField = form.getFieldState('email', formState);
  const isEmailReady = emailField.isDirty && !emailField.invalid;

  // 실패 안내는 meta.errorFeedback이 맡는다. 같은 프레임의 두 번째 탭은 요청 중 표시가 다음 렌더에야 켜져 여기서 막는다
  const handleNextPress = useSingleTap(() => {
    const emailValue = form.getValues('email');
    onRequestCode(emailValue)
      .then(() => onNext(emailValue))
      .catch(noop);
  });

  return (
    <Box className="flex-1">
      <FormStepLayout
        title={t('forgotPassword.emailTitle')}
        footer={
          <KeyboardAdaptiveButton
            onPress={handleNextPress}
            isDisabled={!isEmailReady}
            isLoading={isRequesting}
          >
            {t('forgotPassword.next')}
          </KeyboardAdaptiveButton>
        }
      >
        <Animated.View entering={FadeIn.duration(ANIMATION.durationMs.normal)}>
          <VStack gap={8}>
            <Controller
              control={control}
              name="email"
              render={({ field: { ref, onChange, onBlur, value }, fieldState: { error } }) => (
                <VStack gap={8}>
                  <Input
                    ref={ref}
                    placeholder={t('forgotPassword.emailPlaceholder')}
                    value={value}
                    onChange={onChange}
                    onBlur={onBlur}
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoFocus
                    returnKeyType="done"
                    submitBehavior="submit"
                    isInvalid={error != null}
                    errorMessage={resolveValidationMessage(error, {
                      default: 'email.invalid',
                      byType: { too_big: 'email.tooLong' },
                    })}
                    onSubmitEditing={() => {
                      if (isEmailReady && !isRequesting) {
                        handleNextPress();
                      }
                    }}
                  />
                  <SuggestedEmailDomainList value={value} onChange={onChange} />
                </VStack>
              )}
            />
          </VStack>
        </Animated.View>
      </FormStepLayout>
    </Box>
  );
}

interface VerificationCodeStepProps {
  form: ForgotPasswordForm;
  email: string;
  isResending: boolean;
  onResend: () => Promise<unknown>;
  onNext: () => void;
}

// 코드는 마지막에 서버가 확인한다. 여기서는 받아 두고 새 비밀번호 단계로 간다
function VerificationCodeStep({
  form,
  email,
  isResending,
  onResend,
  onNext,
}: VerificationCodeStepProps) {
  const { errors } = useFormState({ control: form.control, name: 'code' });

  return (
    <EmailVerificationCodeStep
      email={email}
      isRejected={errors.code != null}
      isResending={isResending}
      onComplete={async (code) => {
        form.setValue('code', code, { shouldValidate: true });
        onNext();
      }}
      onResend={onResend}
    />
  );
}

interface NewPasswordStepProps {
  form: ForgotPasswordForm;
  /** 새 비밀번호 단계 다음 확인 단계는 새 비밀번호 칸 위에 확인 칸을 더한다 */
  step: NewPasswordStepName;
  /** 이 단계의 칸을 다 적고 버튼이나 키보드로 넘어갈 때 부른다. 마지막 단계에서는 제출이다 */
  onNext: () => void;
}

function NewPasswordStep({ form, step, onNext }: NewPasswordStepProps) {
  const { t } = useTranslation('auth');
  const { control } = form;
  const formState = useFormState({ control, name: ['newPassword', 'newPasswordConfirm'] });

  useFocusOnStepBack({ step, firstStep: 'newPassword', focus: () => form.setFocus('newPassword') });

  const newPasswordField = form.getFieldState('newPassword', formState);
  const newPasswordConfirmField = form.getFieldState('newPasswordConfirm', formState);
  const isNewPasswordReady = newPasswordField.isDirty && !newPasswordField.invalid;
  const isNextEnabled = match(step)
    .with('newPassword', () => isNewPasswordReady)
    .with(
      'newPasswordConfirm',
      () =>
        isNewPasswordReady && newPasswordConfirmField.isDirty && !newPasswordConfirmField.invalid,
    )
    .exhaustive();
  // 재설정하면 로그인으로 바뀌는 동안에도 같은 값이 남는다. 다시 보내면 쓴 코드라 거절된다
  const isSubmitting = formState.isSubmitting || formState.isSubmitSuccessful;

  const openNextStepOrSubmit = () => {
    if (isNextEnabled && !isSubmitting) {
      onNext();
    }
  };

  return (
    <Box className="flex-1">
      <FormStepLayout
        title={t('forgotPassword.newPasswordTitle')}
        footer={
          <KeyboardAdaptiveButton
            onPress={openNextStepOrSubmit}
            isDisabled={!isNextEnabled}
            isLoading={isSubmitting}
          >
            {t(step === 'newPassword' ? 'forgotPassword.next' : 'forgotPassword.submit')}
          </KeyboardAdaptiveButton>
        }
      >
        {step === 'newPasswordConfirm' && (
          <RevealedField onRevealed={() => form.setFocus('newPasswordConfirm')}>
            <Controller
              control={control}
              name="newPasswordConfirm"
              render={({ field: { ref, onChange, value }, fieldState }) => {
                // 새 비밀번호를 고치면 비어 있는 확인 칸도 다시 검사해 오류가 생긴다. 확인 칸에 적기 전에는 보이지 않는다
                const error = fieldState.isDirty ? fieldState.error : undefined;
                return (
                  <PasswordInput
                    ref={ref}
                    label={t('forgotPassword.newPasswordConfirmLabel')}
                    placeholder={t('forgotPassword.newPasswordConfirmPlaceholder')}
                    value={value}
                    onChange={onChange}
                    textContentType="newPassword"
                    autoComplete="new-password"
                    returnKeyType="done"
                    isInvalid={error != null}
                    errorMessage={resolveValidationMessage(error, {
                      default: 'password.mismatch',
                    })}
                    onSubmitEditing={openNextStepOrSubmit}
                  />
                );
              }}
            />
            <Spacing size={8} />
          </RevealedField>
        )}

        <Animated.View entering={FadeIn.duration(ANIMATION.durationMs.normal)}>
          <Controller
            control={control}
            name="newPassword"
            // 새 비밀번호를 고치면 이미 적은 확인 칸의 일치 여부도 다시 본다
            rules={{ deps: 'newPasswordConfirm' }}
            render={({ field: { ref, onChange, value } }) => (
              <VStack gap={4}>
                <PasswordInput
                  ref={ref}
                  label={t('forgotPassword.newPasswordLabel')}
                  placeholder={t('forgotPassword.newPasswordPlaceholder')}
                  value={value}
                  onChange={onChange}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  autoFocus={step === 'newPassword'}
                  submitBehavior="submit"
                  returnKeyType="next"
                  hasErrorMessage={false}
                  onSubmitEditing={openNextStepOrSubmit}
                />
                <PasswordStrengthIndicator password={value} />
              </VStack>
            )}
          />
        </Animated.View>
      </FormStepLayout>
    </Box>
  );
}
