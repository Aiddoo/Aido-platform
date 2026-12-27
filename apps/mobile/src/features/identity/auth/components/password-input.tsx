import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { EyeIcon, EyeOffIcon, IconButton, Input } from '@src/shared/ui';
import { useState, type ComponentProps } from 'react';

const EYE_ICON_SIZE = 20;

export interface PasswordInputProps extends Omit<
  ComponentProps<typeof Input>,
  'secureTextEntry' | 'right'
> {}

export function PasswordInput(props: PasswordInputProps) {
  const { t } = useTranslation('auth');
  const eyeIconSize = useFontScaledSize()(EYE_ICON_SIZE);
  const [isSecure, setIsSecure] = useState(true);

  return (
    <Input
      autoCapitalize="none"
      autoCorrect={false}
      secureTextEntry={isSecure}
      right={
        <IconButton
          accessibilityLabel={t(isSecure ? 'forms.showPassword' : 'forms.hidePassword')}
          icon={
            isSecure ? (
              <EyeIcon width={eyeIconSize} height={eyeIconSize} colorClassName="text-foreground" />
            ) : (
              <EyeOffIcon
                width={eyeIconSize}
                height={eyeIconSize}
                colorClassName="text-foreground"
              />
            )
          }
          onPress={() => setIsSecure((value) => !value)}
        />
      }
      {...props}
    />
  );
}
