import { TODO_LIMITS } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import { resolveValidationMessage } from '@src/shared/i18n/validation-message';
import { TextArea } from '@src/shared/ui';
import { useEffect, useEffectEvent, useState } from 'react';
import type { FieldError, RefCallBack } from 'react-hook-form';

import {
  createSingleLineTitle,
  findPastedTodoTitles,
  type PastedTodoTitles,
} from '../domains/pasted-todo-titles.model';

interface TodoCreateTitleInputProps {
  ref: RefCallBack;
  value: string;
  onChange: (title: string) => void;
  /** 여러 줄을 붙여넣었다. 칸에는 이미 한 줄로 이은 글이 들어 있다 */
  onLinesPaste: (pasted: PastedTodoTitles) => void;
  error: FieldError | undefined;
  isVoiceFailed: boolean;
  isAutoFocusDeferred: boolean;
  isVoiceRestarting: boolean;
  onFocusChange: (isFocused: boolean) => void;
  onSubmitEditing: () => void;
  onRevalidate: () => void;
}

/**
 * 제목은 한 줄이지만 칸은 여러 줄 칸이다. iOS의 한 줄 칸(UITextField)은 붙여넣은 줄바꿈을 지운 글만 준다.
 * 완료 키는 줄을 바꾸지 않고 보내므로 줄바꿈은 붙여넣기로만 들어온다
 */
export function TodoCreateTitleInput({
  ref,
  value,
  onChange,
  onLinesPaste,
  error,
  isVoiceFailed,
  isAutoFocusDeferred,
  isVoiceRestarting,
  onFocusChange,
  onSubmitEditing,
  onRevalidate,
}: TodoCreateTitleInputProps) {
  const { t } = useTranslation('todo');
  // 넘긴 상태는 이 칸만 기억해 글자를 칠 때 시트가 다시 그려지지 않는다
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

  const handleChange = (text: string) => {
    onChange(createSingleLineTitle(text));
    const pasted = findPastedTodoTitles(text);
    if (pasted != null) {
      onLinesPaste(pasted);
    }
  };

  return (
    // 넘친 글은 칸 안에서 스크롤한다. maxLength는 붙여넣은 여러 줄과 말한 글의 200자 뒤를 지워 쓰지 않는다
    <TextArea
      ref={ref}
      autoFocus={!isVoiceRestarting && (isVoiceFailed || !isAutoFocusDeferred)}
      placeholder={t('add.placeholder')}
      value={value}
      onChange={handleChange}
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
      testID="todo-add-title-input"
    />
  );
}
