const MEMO_ROOT_SEGMENT = 'memo';
/** 1.19.x까지 메모 탭에서 녹음을 바로 시작하던 요청이다 */
const START_VOICE_NOTE = { param: 'startVoiceNote', value: '1' } as const;

/** 1.19.x까지 열리던 메모 주소가 이제 여는 곳. 메모 주소가 아니면 null을 돌려주어 그대로 통과시킨다 */
export function findMemoSystemPath(url: string, appScheme: string) {
  const schemePrefix = `${appScheme}://`;
  const path = url.startsWith(schemePrefix) ? url.slice(schemePrefix.length) : url;
  const [pathname = '', query = ''] = path.replace(/#.*$/u, '').split('?', 2);
  const [firstSegment] = pathname.replace(/^\/+/u, '').split('/', 1);
  if (firstSegment !== MEMO_ROOT_SEGMENT) {
    return null;
  }

  const isVoiceNoteStart =
    new URLSearchParams(query).get(START_VOICE_NOTE.param) === START_VOICE_NOTE.value;
  return isVoiceNoteStart ? '/voice-notes/record' : '/feed';
}
