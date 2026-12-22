import { getToastDuration } from './get-toast-duration';

describe('getToastDuration', () => {
  it.each([
    { name: '한 줄', hasDescription: false, hasAction: false, expected: 3000 },
    { name: '설명', hasDescription: true, hasAction: false, expected: 5000 },
    { name: '버튼', hasDescription: false, hasAction: true, expected: 6000 },
    { name: '설명과 버튼', hasDescription: true, hasAction: true, expected: 6000 },
  ])('$name 토스트는 $expectedms 동안 보인다', ({ hasDescription, hasAction, expected }) => {
    // When
    const duration = getToastDuration({ hasDescription, hasAction, isScreenReaderEnabled: false });

    // Then
    expect(duration).toBe(expected);
  });

  it('스크린리더가 켜져 있으면 버튼 있는 토스트만 저절로 닫지 않는다', () => {
    // When
    const withAction = getToastDuration({
      hasDescription: false,
      hasAction: true,
      isScreenReaderEnabled: true,
    });
    const withoutAction = getToastDuration({
      hasDescription: true,
      hasAction: false,
      isScreenReaderEnabled: true,
    });

    // Then
    expect(withAction).toBe('persistent');
    expect(withoutAction).toBe(5000);
  });
});
