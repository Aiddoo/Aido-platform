/** 앱에서 테스트 코드만 담는 파일 */
export const TEST_SOURCES = ['**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}', '**/__tests__/**'];

/** 운영 코드에만 거는 앱 묶음이 excludeFiles로 뺀다. 테스트 도구(src/testing)도 테스트로 본다 */
export const TEST_FILES = [...TEST_SOURCES, 'src/testing/**'];

/** 테스트에만 거는 앱 묶음의 files. 도구 스크립트(scripts·plugins)의 테스트는 Jest가 아니라 뺀다 */
export const JEST_FILES = [
  'src/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
  'src/**/__tests__/**',
  'src/testing/**',
];

/** 서버 테스트. 서버는 .test.ts를 쓰지 않는다 */
export const SERVER_TEST_FILES = ['**/*.spec.ts', '**/*.integration-spec.ts'];

/** 서버와 공유 계약의 단위 테스트 */
export const UNIT_TEST_FILES = ['**/*.spec.ts', '**/*.test.ts'];
