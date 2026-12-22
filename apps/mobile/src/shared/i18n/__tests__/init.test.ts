import { i18n } from '../index';

describe('i18n init', () => {
  it('fallback 언어는 en이다', () => {
    // When
    const fallbackLanguages = i18n.options.fallbackLng;

    // Then
    expect(fallbackLanguages).toEqual(['en']);
  });
});
