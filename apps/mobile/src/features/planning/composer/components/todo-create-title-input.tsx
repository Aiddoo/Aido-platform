import { TODO_LIMITS } from '@aido/api/vocabulary';
import { useTranslation } from '@src/shared/i18n';
import { TextArea } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import {
  createSingleLineTitle,
  findPastedTodoTitles,
  type PastedTodoTitles,
} from '../domains/pasted-todo-titles.model';

interface TodoCreateTitleInputProps extends Omit<
  ComponentProps<typeof TextArea>,
  'isInvalid' | 'errorMessage'
> {
  /** 여러 줄을 붙여넣었다. 칸에는 이미 한 줄로 이은 글이 들어 있다 */
  onLinesPaste: (pasted: PastedTodoTitles) => void;
}

/**
 * 제목은 한 줄이지만 칸은 여러 줄 칸이다. iOS의 한 줄 칸(UITextField)은 붙여넣은 줄바꿈을 지운 글만 준다.
 * 완료 키는 줄을 바꾸지 않고 보내므로 줄바꿈은 붙여넣기로만 들어온다
 */
export function TodoCreateTitleInput({
  value,
  onChange,
  onLinesPaste,
  ...props
}: TodoCreateTitleInputProps) {
  const { t } = useTranslation(['todo', 'validation']);
  // 폼 스키마와 같이 앞뒤 공백을 빼고 센다. 저장이 꺼진 이유를 칸 아래에 바로 보인다
  const isTooLong = value.trim().length > TODO_LIMITS.TITLE_MAX_LENGTH;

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
      placeholder={t('todo:add.placeholder')}
      value={value}
      onChange={handleChange}
      isInvalid={isTooLong}
      errorMessage={
        isTooLong
          ? t('validation:todoTitle.tooLong', { count: TODO_LIMITS.TITLE_MAX_LENGTH })
          : undefined
      }
      shouldGrowWithContent
      textSize="b3"
      shouldPreserveErrorSpace={false}
      className="max-h-28 min-h-12"
      returnKeyType="done"
      submitBehavior="submit"
      testID="todo-add-title-input"
      {...props}
    />
  );
}
