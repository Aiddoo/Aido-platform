import { zodResolver } from '@hookform/resolvers/zod';
import { PasswordInput } from '@src/features/identity/auth/components/password-input';
import { PasswordStrengthIndicator } from '@src/features/identity/auth/components/password-strength-indicator';
import { RevealedField } from '@src/features/identity/auth/components/revealed-field';
import {
  findPasswordFieldError,
  PASSWORD_MISMATCH_FIELD_ERROR,
} from '@src/features/identity/auth/domains/auth.error';
import { useFocusOnStepBack } from '@src/features/identity/auth/hooks/use-focus-on-step-back';
import { useChangePasswordMutationOptions } from '@src/features/identity/auth/queries/auth.mutations';
import {
  changePasswordFormSchema,
  type ChangePasswordFormValues,
} from '@src/features/identity/auth/schemas/change-password-form.schema';
import { ANIMATION } from '@src/shared/constants/animation';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTranslation } from '@src/shared/i18n';
import { resolveValidationMessage } from '@src/shared/i18n/validation-message';
import {
  Box,
  FormStepLayout,
  KeyboardAdaptiveButton,
  ReadableContent,
  Spacing,
  VStack,
} from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { Stack, useNavigation } from 'expo-router';
import { Controller, useForm, type UseFormReturn, useFormState } from 'react-hook-form';
import Animated, { FadeIn } from 'react-native-reanimated';
import { match } from 'ts-pattern';

type ChangePasswordStepContexts = {
  currentPassword: Record<string, never>;
  newPassword: Record<string, never>;
  newPasswordConfirm: Record<string, never>;
};

type NewPasswordStepName = 'newPassword' | 'newPasswordConfirm';
type ChangePasswordForm = UseFormReturn<ChangePasswordFormValues>;

/** 현재 비밀번호가 틀리면 그 칸으로 돌아가 보이고, 그 밖의 실패는 토스트로 알린다. 입력값은 그대로 둔다 */
export default function ChangePasswordScreen() {
  const { t } = useTranslation('settings');
  const navigation = useNavigation();
  const dismissKeyboard = useDismissKeyboard();
  const goBack = useGoBack({ fallbackHref: '/settings/profile' });
  const stepper = useStepper<ChangePasswordStepContexts>({
    id: 'change-password',
    initial: { step: 'currentPassword' },
  });
  // 칸은 단계 컴포넌트가 구독해 글자를 쳐도 여기는 다시 그려지지 않는다
  const form = useForm({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', newPasswordConfirm: '' },
    mode: 'onChange',
  });
  const changePassword = useMutation(useChangePasswordMutationOptions());

  // 바꾸는 동안 떠났으면 또 닫지 않고, 남은 폼은 옛 현재 비밀번호라 거절되므로 비우고 첫 단계로 돌린다
  const leaveAfterChange = () => {
    if (navigation.isFocused()) {
      goBack();
      return;
    }
    form.reset();
    stepper.history.backTo('currentPassword');
  };

  const submitPasswordChange = form.handleSubmit(async (values) => {
    await changePassword.mutateAsync(values);
    leaveAfterChange();
  });

  // 그 밖의 실패 안내는 mutation의 meta.errorFeedback이 맡는다
  const handleChangeError = (error: unknown) => {
    const fieldError = findPasswordFieldError(error);
    if (fieldError != null) {
      form.setError('currentPassword', fieldError);
      stepper.history.backTo('currentPassword');
    }
  };
  // 같은 프레임의 두 번째 탭은 isSubmitting이 다음 렌더에야 켜져 여기서 막는다
  const handleChangePress = useSingleTap(() => {
    dismissKeyboard();
    submitPasswordChange().catch(handleChangeError);
  });

  const renderNewPassword = ({ step }: { step: NewPasswordStepName }) => (
    <NewPasswordStep
      form={form}
      step={step}
      onNext={
        step === 'newPassword'
          ? () => stepper.history.push('newPasswordConfirm')
          : handleChangePress
      }
    />
  );

  return (
    <>
      <Stack.Screen options={{ title: t('titles.changePassword') }} />

      <Box className="flex-1 bg-background">
        <ReadableContent flex={1}>
          <stepper.Render
            currentPassword={({ history }) => (
              <CurrentPasswordStep form={form} onNext={() => history.push('newPassword')} />
            )}
            newPassword={renderNewPassword}
            newPasswordConfirm={renderNewPassword}
          />
        </ReadableContent>
      </Box>
    </>
  );
}

interface CurrentPasswordStepProps {
  form: ChangePasswordForm;
  onNext: () => void;
}

function CurrentPasswordStep({ form, onNext }: CurrentPasswordStepProps) {
  const { t } = useTranslation('auth');
  const { control } = form;
  const formState = useFormState({ control, name: 'currentPassword' });
  const currentPasswordField = form.getFieldState('currentPassword', formState);
  const isCurrentPasswordReady = currentPasswordField.isDirty && !currentPasswordField.invalid;

  const handleNextPress = async () => {
    const isCurrentPasswordValid = await form.trigger(['currentPassword']);
    if (isCurrentPasswordValid) {
      onNext();
    }
  };

  return (
    <Box className="flex-1">
      <FormStepLayout
        title={t('changePassword.currentTitle')}
        footer={
          <KeyboardAdaptiveButton onPress={handleNextPress} isDisabled={!isCurrentPasswordReady}>
            {t('changePassword.next')}
          </KeyboardAdaptiveButton>
        }
      >
        <Animated.View entering={FadeIn.duration(ANIMATION.durationMs.normal)}>
          <Controller
            control={control}
            name="currentPassword"
            render={({ field: { ref, onChange, value }, fieldState: { error } }) => (
              <PasswordInput
                ref={ref}
                label={t('changePassword.currentLabel')}
                placeholder={t('changePassword.currentPlaceholder')}
                value={value}
                onChange={onChange}
                textContentType="password"
                autoComplete="password"
                autoFocus
                submitBehavior="submit"
                returnKeyType="next"
                isInvalid={error != null}
                errorMessage={resolveValidationMessage(error, {
                  default: 'currentPassword.required',
                  byType: { [PASSWORD_MISMATCH_FIELD_ERROR.type]: 'currentPassword.mismatch' },
                })}
                onSubmitEditing={() => {
                  if (isCurrentPasswordReady) {
                    handleNextPress();
                  }
                }}
              />
            )}
          />
        </Animated.View>
      </FormStepLayout>
    </Box>
  );
}

interface NewPasswordStepProps {
  form: ChangePasswordForm;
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
  // 바꾸면 화면이 내려가는 동안에도 같은 값이 남는다. 다시 보내면 옛 현재 비밀번호라 거절된다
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
            {t(step === 'newPassword' ? 'changePassword.next' : 'changePassword.submit')}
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
