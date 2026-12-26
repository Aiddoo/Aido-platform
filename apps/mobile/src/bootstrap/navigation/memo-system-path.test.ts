import { findMemoSystemPath } from './memo-system-path';

describe('findMemoSystemPath', () => {
  it.each([
    ['메모 목록', 'aido://memo', '/feed'],
    ['끝에 빗금이 붙은 메모 목록', 'aido://memo/', '/feed'],
    ['빗금 셋으로 적은 메모 목록', 'aido:///memo', '/feed'],
    ['스킴 없이 온 메모 목록', '/memo', '/feed'],
    ['넓은 화면에서 고른 메모', 'aido://memo?memoId=5', '/feed'],
    ['새 메모', 'aido://memo/create', '/feed'],
    ['메모 하나', 'aido://memo/12', '/feed'],
    ['AI로 나누기', 'aido://memo/12/ai-review', '/feed'],
    ['녹음 바로 시작', 'aido://memo?startVoiceNote=1', '/voice-notes/record'],
    ['끈 녹음 시작 값', 'aido://memo?startVoiceNote=0', '/feed'],
  ])('%s(%s)은 %s를 연다', (_name, url, expected) => {
    // When
    const path = findMemoSystemPath(url, 'aido');

    // Then
    expect(path).toBe(expected);
  });

  it.each([
    ['이름이 비슷한 다른 주소', 'aido://memories'],
    ['할 일', 'aido://feed?action=add-todo'],
    ['로그인 콜백', 'aido://auth/kakao?code=memo'],
    ['웹 주소', 'https://aido.kr/memo'],
    ['다른 앱 스킴', 'kakao123://memo'],
    ['빈 주소', 'aido://'],
  ])('%s(%s)는 맡지 않는다', (_name, url) => {
    // When
    const path = findMemoSystemPath(url, 'aido');

    // Then
    expect(path).toBeNull();
  });
});
