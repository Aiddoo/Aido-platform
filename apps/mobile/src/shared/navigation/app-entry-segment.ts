/** `(auth)`는 로그인 직후 Index로 넘어가기 전 한 커밋이고, `auth`는 곧 닫히는 Android OAuth 콜백 화면이다 */
const APP_ENTRY_SEGMENTS: ReadonlySet<string | undefined> = new Set([
  undefined,
  'loading',
  '(auth)',
  'auth',
]);

/** 로그인한 사람이 곧 다른 화면으로 넘어갈 입구인지(`useSegments()`의 첫 칸). 여기서 이동하면 뒤따르는 Redirect가 덮는다 */
export function isAppEntrySegment(firstSegment: string | undefined): boolean {
  return APP_ENTRY_SEGMENTS.has(firstSegment);
}
