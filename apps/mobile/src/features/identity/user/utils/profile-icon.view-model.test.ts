import { findMascotCoat, getProfileIconSource } from './profile-icon.view-model';

describe('getProfileIconSource', () => {
  it.each(['russian_blue', 'cream_cat', 'tuxedo_cat'])(
    '신규 키 %s는 로컬 이미지로 표시한다',
    (key) => {
      // Given
      const profileImage = key;

      // When
      const source = getProfileIconSource(profileImage);

      // Then
      expect(source).not.toEqual({ uri: profileImage });
      expect(source).not.toBe(getProfileIconSource(null));
    },
  );

  it('모르는 키를 이미지 URL로 요청하지 않고 기본 아이콘으로 표시한다', () => {
    // Given
    const unknownKey = 'future_cat';

    // When
    const source = getProfileIconSource(unknownKey);

    // Then
    expect(source).toBe(getProfileIconSource(null));
  });

  it('기존 HTTP 프로필 이미지 URL은 그대로 표시한다', () => {
    // Given
    const profileImage = 'https://example.com/profile.png';

    // When
    const source = getProfileIconSource(profileImage);

    // Then
    expect(source).toEqual({ uri: profileImage });
  });
});

describe('findMascotCoat', () => {
  it.each([
    ['고른 고양이', 'black_cat', 'black_cat'],
    ['고르지 않음', null, 'default'],
    ['모르는 키', 'future_cat', 'default'],
    ['올린 사진', 'https://example.com/profile.png', null],
  ])('%s이면 %s는 %s다', (_name, profileImage, expected) => {
    // When
    const coat = findMascotCoat(profileImage);

    // Then
    expect(coat).toBe(expected);
  });
});
