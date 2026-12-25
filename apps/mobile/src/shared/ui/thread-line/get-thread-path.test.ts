import { getThreadPath } from './get-thread-path';

describe('getThreadPath', () => {
  it('부모 실의 가운데에서 내려와 16pt로 굽어 딸린 도장의 왼쪽 테두리에서 끝난다', () => {
    // When
    const path = getThreadPath({ x: 14, toX: 40, y: 22 });

    // Then
    expect(path).toEqual({
      left: 13,
      width: 27,
      height: 23,
      d: 'M1 0V6A16 16 0 0 0 17 22H27',
    });
  });

  it.each([
    {
      title: '옆 자리가 좁으면',
      bend: { x: 14, toX: 24, y: 22 },
      d: 'M1 0V12A10 10 0 0 0 11 22H11',
    },
    { title: '줄이 낮으면', bend: { x: 14, toX: 40, y: 10 }, d: 'M1 0V0A10 10 0 0 0 11 10H27' },
    {
      title: '닿을 곳이 바로 아래면',
      bend: { x: 14, toX: 14, y: 22 },
      d: 'M1 0V22A0 0 0 0 0 1 22H1',
    },
  ])('$title 굽이를 줄여 되돌아가는 선을 만들지 않는다', ({ bend, d }) => {
    // When
    const path = getThreadPath(bend);

    // Then
    expect(path.d).toBe(d);
  });
});
