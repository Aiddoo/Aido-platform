import { useTranslation } from '@src/shared/i18n';
import { TextArea } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { createSingleLineTitle } from '../domains/todo.model';

interface TodoTitleInputProps extends ComponentProps<typeof TextArea> {
  /** 줄이 나뉜 글을 붙여넣었다. 한 줄로 이은 제목은 `onChange`로 먼저 간다 */
  onPastedLines?: (text: string) => void;
}

/**
 * 할 일을 쓰고 고치는 창의 제목 칸. 상자 없이 큰 글자로 두고 긴 제목은 줄이 늘어난다.
 * 제목은 한 줄이지만 칸은 여러 줄 칸이다. iOS의 한 줄 칸(UITextField)은 붙여넣은 줄바꿈을 지운 글만 준다.
 * 완료 키는 줄을 바꾸지 않고 보내므로 줄바꿈은 붙여넣기로만 들어온다
 */
export function TodoTitleInput({ onChange, onPastedLines, ...props }: TodoTitleInputProps) {
  const { t } = useTranslation('todo');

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
      textSize="t3"
      shouldPreserveErrorSpace={false}
      placeholder={t('add.placeholder')}
      onChange={handleChange}
      returnKeyType="done"
      submitBehavior="submit"
      {...props}
    />
  );
}
