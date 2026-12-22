import { TODO_LIMITS } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import { resolveValidationMessage } from '@src/shared/i18n/validation-message';
import { Input, TextArea } from '@src/shared/ui';
import { useEffect, useEffectEvent, useState } from 'react';
import type { FieldError, RefCallBack } from 'react-hook-form';

interface TodoCreateTitleInputProps {
  ref: RefCallBack;
  value: string;
  onChange: (title: string) => void;
  error: FieldError | undefined;
  isVoiceFailed: boolean;
  isAutoFocusDeferred: boolean;
  isVoiceRestarting: boolean;
  onFocusChange: (isFocused: boolean) => void;
  onSubmitEditing: () => void;
  onRevalidate: () => void;
}

/** 한도를 넘기면 여러 줄 칸으로 바꾼다. 넘긴 상태는 이 칸만 기억해 글자를 칠 때 시트가 다시 그려지지 않는다 */
export function TodoCreateTitleInput({
  ref,
  value,
  onChange,
  error,
  isVoiceFailed,
  isAutoFocusDeferred,
  isVoiceRestarting,
  onFocusChange,
  onSubmitEditing,
  onRevalidate,
}: TodoCreateTitleInputProps) {
  const { t } = useTranslation('todo');
  // 한도 아래로 지워도 칸을 바꾸지 않는다. 다시 마운트되면 커서와 키보드가 튄다
  const [hasExceededTitleLimit, setHasExceededTitleLimit] = useState(false);
  if (!hasExceededTitleLimit && value.length > TODO_LIMITS.TITLE_MAX_LENGTH) {
    setHasExceededTitleLimit(true);
  }
  const revalidate = useEffectEvent(onRevalidate);

  // 한도를 넘긴 뒤로는 글자를 고칠 때마다 다시 검사해 저장이 꺼진 이유를 칸 아래에 바로 보인다
  useEffect(() => {
    if (hasExceededTitleLimit) {
      revalidate();
    }
  }, [hasExceededTitleLimit, value]);

  if (isVoiceFailed || hasExceededTitleLimit) {
    return (
      // 넘친 글은 한 줄 칸으로 돌아가지 않고 칸 안에서 스크롤한다. maxLength는 Android가 200자 뒤를 지워 쓰지 않는다
      <TextArea
        ref={ref}
        autoFocus={!isVoiceRestarting}
        placeholder={t('add.placeholder')}
        value={value}
        onChange={onChange}
        isInvalid={error?.type === 'too_big'}
        errorMessage={
          error?.type === 'too_big'
            ? resolveValidationMessage(error, { default: 'todoTitle.tooLong' })
            : undefined
        }
        shouldGrowWithContent
        textSize="b3"
        shouldPreserveErrorSpace={false}
        className="max-h-28 min-h-12"
        returnKeyType="done"
        submitBehavior="submit"
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        onSubmitEditing={onSubmitEditing}
      />
    );
  }

  return (
    <Input
      ref={ref}
      autoFocus={!isAutoFocusDeferred && !isVoiceRestarting}
      onFocus={() => onFocusChange(true)}
      onBlur={() => onFocusChange(false)}
      placeholder={t('add.placeholder')}
      value={value}
      onChange={onChange}
      maxLength={TODO_LIMITS.TITLE_MAX_LENGTH}
      size="medium"
      renderErrorMessage={false}
      returnKeyType="done"
      onSubmitEditing={onSubmitEditing}
      testID="todo-add-title-input"
    />
  );
}
