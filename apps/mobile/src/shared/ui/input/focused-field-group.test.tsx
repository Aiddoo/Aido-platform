import { fireEvent, render, screen } from '@testing-library/react-native';
import { noop } from 'es-toolkit';

import { FocusedFieldContext, type FocusedFieldNode } from './focused-field';
import { FocusedFieldGroup } from './focused-field-group';
import { Input } from './input';

describe('FocusedFieldGroup', () => {
  async function renderGroup() {
    const reports: { node: FocusedFieldNode; isFocused: boolean }[] = [];
    await render(
      <FocusedFieldContext value={(node, isFocused) => reports.push({ node, isFocused })}>
        <FocusedFieldGroup>
          <Input label="이메일" value="" onChange={noop} />
          <Input label="비밀번호" value="" onChange={noop} />
        </FocusedFieldGroup>
      </FocusedFieldContext>,
    );
    return reports;
  }

  it('어느 칸을 눌러도 같은 묶음을 알린다', async () => {
    // Given
    const reports = await renderGroup();

    // When
    await fireEvent(screen.getByLabelText('이메일'), 'focus');
    await fireEvent(screen.getByLabelText('비밀번호'), 'focus');

    // Then
    expect(reports.map(({ isFocused }) => isFocused)).toEqual([true, true]);
    expect(reports[1]?.node).toBe(reports[0]?.node);
  });

  it('다음 칸으로 옮긴 뒤 늦게 온 앞 칸의 blur는 알리지 않는다', async () => {
    // Given
    const reports = await renderGroup();
    await fireEvent(screen.getByLabelText('이메일'), 'focus');
    await fireEvent(screen.getByLabelText('비밀번호'), 'focus');

    // When
    await fireEvent(screen.getByLabelText('이메일'), 'blur');

    // Then
    expect(reports.at(-1)?.isFocused).toBe(true);
  });
});
