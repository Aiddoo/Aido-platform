/** 단언 없는 테스트를 찾을 때 단언으로 볼 함수. `expectError` 같은 도우미와 supertest의 `.expect()`를 함께 센다 */
const ASSERT_FUNCTION_NAMES = ['expect', 'expectTypeOf', 'assert*', 'expect*', '**.expect'];

/**
 * 서버와 계약 패키지 테스트의 Vitest 공식 규칙. correctness 묶음은 plugins에 vitest를 넣으면 저절로 켜진다
 * @type {import('oxlint').DummyRuleMap}
 */
export const VITEST_RULES = {
  'vitest/consistent-test-it': ['error', { fn: 'it', withinDescribe: 'it' }],
  'vitest/expect-expect': ['error', { assertFunctionNames: ASSERT_FUNCTION_NAMES }],
  'vitest/hoisted-apis-on-top': 'error',
  'vitest/no-commented-out-tests': 'error',
  'vitest/no-conditional-tests': 'error',
  'vitest/no-disabled-tests': 'error',
  'vitest/no-duplicate-hooks': 'error',
  'vitest/no-focused-tests': 'error',
  'vitest/no-identical-title': 'error',
  'vitest/no-import-node-test': 'error',
  'vitest/prefer-comparison-matcher': 'error',
  'vitest/prefer-hooks-on-top': 'error',
  'vitest/prefer-strict-boolean-matchers': 'error',
  'vitest/prefer-to-have-length': 'error',
  'vitest/valid-describe-callback': 'error',
  'vitest/valid-expect': ['error', { maxArgs: 2 }],
  'vitest/valid-title': 'error',
  // 실패 경로를 catch로 받는 테스트가 많아 도우미로 모으기 전까지 끈다
  'vitest/no-conditional-expect': 'off',
  // 요청이 새지 않았는지처럼 테스트마다 볼 것을 afterEach와 계약 정리 함수에서 단언한다
  'vitest/no-standalone-expect': 'off',
  // 오류는 코드와 상태로 확인한다. 문구 없는 toThrow()는 값이 거절되는지만 보는 자리다
  'vitest/require-to-throw-message': 'off',
  // 호출 인자 타입은 tsc가 본다
  'vitest/require-mock-type-parameters': 'off',
};
