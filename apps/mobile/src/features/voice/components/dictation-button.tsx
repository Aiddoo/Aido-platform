import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  getTouchTargetInset,
  IconButton,
  type IconButtonProps,
  MicIcon,
  StopIcon,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useRef } from 'react';

import { useDictation } from '../hooks/use-dictation';

/** className의 `size-9`와 같은 값 */
const BUTTON_SIZE_PT = 36;

interface DictationButtonProps extends Omit<
  IconButtonProps,
  'icon' | 'accessibilityLabel' | 'onChange' | 'style'
> {
  value: string;
  onChange: (value: string) => void;
  /** 빈 칸에서만 권한다. 듣는 동안에는 글자가 차도 멈출 수 있게 남는다 */
  shouldHideWhenFilled?: boolean;
}

export function DictationButton({
  value,
  onChange,
  shouldHideWhenFilled = false,
  className,
  onPress,
  ...props
}: DictationButtonProps) {
  const dismissKeyboard = useDismissKeyboard();
  const { t } = useTranslation('voice');
  const fontScaledSize = useFontScaledSize();
  const baseTextRef = useRef('');
  const [{ isListening }, { start, stop }] = useDictation({
    onResult: (transcript) => onChange(`${baseTextRef.current}${transcript}`),
  });

  const handlePress = () => {
    if (isListening) {
      stop();
      return;
    }
    dismissKeyboard();
    baseTextRef.current = value.trim().length > 0 ? `${value.trim()} ` : '';
    start();
  };

  if (shouldHideWhenFilled && value.trim() !== '' && !isListening) {
    return null;
  }
  return (
    <IconButton
      accessibilityLabel={isListening ? t('dictation.stop') : t('dictation.start')}
      icon={
        isListening ? (
          <StopIcon
            width={fontScaledSize(20)}
            height={fontScaledSize(20)}
            colorClassName="text-danger"
          />
        ) : (
          <MicIcon
            width={fontScaledSize(20)}
            height={fontScaledSize(20)}
            colorClassName="text-foreground"
          />
        )
      }
      hitSlop={getTouchTargetInset(BUTTON_SIZE_PT)}
      {...props}
      onPress={(event) => {
        handlePress();
        // asChild 트리거·코치마크가 자식에 넣은 onPress를 이어 불러 그 누름이 사라지지 않게 한다
        if (typeof onPress === 'function') {
          onPress(event);
        }
      }}
      className={cn('size-9 min-h-0 min-w-0 rounded-full bg-accent-soft', className)}
    />
  );
}
