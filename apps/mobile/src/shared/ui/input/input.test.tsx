import { fireEvent, render, screen } from '@testing-library/react-native';

import { TextArea } from '../text-area/text-area';
import { Input } from './input';

describe('입력 잠금', () => {
  it('저장 중에 네이티브 옵션이 한 줄 입력과 여러 줄 입력의 잠금을 풀지 않는다', async () => {
    // Given
    const changes: string[] = [];
    const onChange = (value: string) => changes.push(value);
    await render(
      <>
        <Input label="제목" value="초안" onChange={onChange} isDisabled editable />
        <TextArea label="내용" value="메모" onChange={onChange} isDisabled readOnly={false} />
      </>,
    );

    // When
    await fireEvent.changeText(screen.getByLabelText('제목'), '새 제목');
    await fireEvent.changeText(screen.getByLabelText('내용'), '새 내용');

    // Then
    expect(changes).toEqual([]);
    expect(screen.getByLabelText('제목')).toBeDisabled();
    expect(screen.getByLabelText('내용')).toBeDisabled();
  });

  it('입력 가능한 칸은 지정한 이름으로 찾고 입력값을 한 번 전달한다', async () => {
    // Given
    const changes: string[] = [];
    await render(
      <Input
        label="이름"
        accessibilityLabel="표시 이름"
        value=""
        onChange={(value) => changes.push(value)}
      />,
    );

    // When
    await fireEvent.changeText(screen.getByLabelText('표시 이름'), '아이두');

    // Then
    expect(changes).toEqual(['아이두']);
  });
});
