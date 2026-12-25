import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { ArrowUpIcon, IconButton, type IconButtonProps } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { Spinner } from 'heroui-native';

interface TodoComposerSubmitButtonProps extends Omit<
  IconButtonProps,
  'icon' | 'accessibilityLabel'
> {
  /** 보내는 동안에는 눌리지 않는다 */
  isSubmitting: boolean;
}

/** 작성 줄 끝의 둥근 저장. 큰 글꼴에서도 칩 자리를 빼앗지 않게 칸은 44로 두고 화살표만 키운다 */
export function TodoComposerSubmitButton({
  isDisabled = false,
  isSubmitting,
  className,
  ...props
}: TodoComposerSubmitButtonProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const spinnerColor = useResolvedColor('text-accent-foreground');
  const isLocked = isDisabled || isSubmitting;
  // 보내는 동안에는 눌리지 않아도 누른 버튼의 색을 지킨다
  const hasDisabledFace = isDisabled && !isSubmitting;

  return (
    <IconButton
      accessibilityLabel={t('add.save')}
      accessibilityState={{ disabled: isLocked, busy: isSubmitting }}
      icon={
        isSubmitting ? (
          <Spinner size="sm" color={spinnerColor} />
        ) : (
          <ArrowUpIcon
            width={fontScaledSize(20)}
            height={fontScaledSize(20)}
            colorClassName={cn(
              hasDisabledFace && 'text-muted',
              !hasDisabledFace && 'text-accent-foreground',
            )}
          />
        )
      }
      isDisabled={isLocked}
      className={cn(
        'size-11 rounded-full',
        hasDisabledFace && 'bg-track',
        !hasDisabledFace && 'bg-accent',
        className,
      )}
      {...props}
    />
  );
}
