import { cn } from './cn';
import { tv } from './tv';

describe('tv', () => {
  it.each([
    ['text-b1', 'text-t2'],
    ['text-(length:--text-b1)', 'text-t2'],
  ])('글자 크기 %s와 색상을 각각 마지막 값으로 병합한다', (initialSize, nextSize) => {
    // Given
    const base = `${initialSize} text-red-500`;
    const override = `${nextSize} text-blue-500`;
    const variants = tv({ base });

    // When
    const fromVariant = variants({ className: override });
    const fromClasses = cn(base, [false, { [nextSize]: true }], 'text-blue-500');

    // Then
    expect(fromVariant).toBe(override);
    expect(fromClasses).toBe(override);
  });
});
