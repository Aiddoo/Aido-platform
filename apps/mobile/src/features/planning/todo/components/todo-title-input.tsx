import { TODO_LIMITS } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import { Text, TextArea } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { createSingleLineTitle, isTodoTitleTooLong } from '../domains/todo.model';

interface TodoTitleInputProps extends Omit<
  ComponentProps<typeof TextArea>,
  'isInvalid' | 'errorMessage' | 'counter'
> {
  /** 줄이 나뉜 글을 붙여넣었다. 한 줄로 이은 제목은 `onChange`로 먼저 간다 */
  onPastedLines?: (text: string) => void;
}

/**
 * 할 일을 쓰고 고치는 창의 제목 칸. 상자 없이 큰 글자로 두고 긴 제목은 줄이 늘어난다.
 * 제목은 한 줄이지만 칸은 여러 줄 칸이다. iOS의 한 줄 칸(UITextField)은 붙여넣은 줄바꿈을 지운 글만 준다.
 * 완료 키는 줄을 바꾸지 않고 보내므로 줄바꿈은 붙여넣기로만 들어온다.
 * 한도를 넘은 글은 지우지 않고 알린다. `maxLength`는 붙여넣은 글의 뒤를 지우고 한글을 조합하는 중에 글자를 깬다
 */
export function TodoTitleInput({ value, onChange, onPastedLines, ...props }: TodoTitleInputProps) {
  const { t } = useTranslation(['todo', 'validation']);
  const isTooLong = isTodoTitleTooLong(value);

  const handleChange = (text: string) => {
    const title = createSingleLineTitle(text);
    onChange(title);
    if (title !== text) {
      onPastedLines?.(text);
    }
  };

  return (
    <TextArea
      variant="title"
      value={value}
      shouldPreserveErrorSpace={false}
      placeholder={t('add.placeholder')}
      onChange={handleChange}
      returnKeyType="done"
      submitBehavior="submit"
      isInvalid={isTooLong}
      errorMessage={
        isTooLong
          ? t('validation:todoTitle.tooLong', { count: TODO_LIMITS.TITLE_MAX_LENGTH })
          : undefined
      }
      counter={
        isTooLong ? (
          <Text size="b4" weight="semibold" color="danger" className="tabular-nums">
            {value.trim().length}/{TODO_LIMITS.TITLE_MAX_LENGTH}
          </Text>
        ) : undefined
      }
      {...props}
    />
  );
}
