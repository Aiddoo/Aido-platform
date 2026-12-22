import { getToastDurationMs } from './get-toast-duration';

describe('getToastDurationMs', () => {
  it.each([
    { name: '한 줄', hasDescription: false, hasAction: false, expected: 3000 },
    { name: '설명', hasDescription: true, hasAction: false, expected: 5000 },
    { name: '버튼', hasDescription: false, hasAction: true, expected: 6000 },
    { name: '설명과 버튼', hasDescription: true, hasAction: true, expected: 6000 },
  ])('$name 토스트는 $expectedms 동안 보인다', ({ hasDescription, hasAction, expected }) => {
    // When
    const durationMs = getToastDurationMs({
      hasDescription,
      hasAction,
      isScreenReaderEnabled: false,
    });

    // Then
    expect(durationMs).toBe(expected);
  });

  it.each([
    { name: '한 줄', hasDescription: false, hasAction: false, expected: 6000 },
    { name: '설명', hasDescription: true, hasAction: false, expected: 10_000 },
    { name: '버튼', hasDescription: false, hasAction: true, expected: 30_000 },
  ])(
    '스크린리더가 켜져 있으면 $name 토스트를 $expectedms 동안 둔다',
    ({ hasDescription, hasAction, expected }) => {
      // When
      const durationMs = getToastDurationMs({
        hasDescription,
        hasAction,
        isScreenReaderEnabled: true,
      });

      // Then
      expect(durationMs).toBe(expected);
    },
  );
});
