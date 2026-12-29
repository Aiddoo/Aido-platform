/**
 * 서버·앱·도구가 함께 켜는 현대 문법
 * @type {import('oxlint').DummyRuleMap}
 */
export const MODERN_SYNTAX = {
  'eslint/no-var': 'error',
  'eslint/prefer-object-has-own': 'error',
  'eslint/prefer-object-spread': 'error',
  'unicorn/no-array-for-each': 'error',
  'unicorn/no-array-reverse': 'error',
  'unicorn/no-array-sort': 'error',
  'unicorn/prefer-array-find': 'error',
  'unicorn/prefer-array-flat': 'error',
  'unicorn/prefer-array-flat-map': 'error',
  'unicorn/prefer-array-some': 'error',
  'unicorn/prefer-at': 'error',
  'unicorn/prefer-date-now': 'error',
  'unicorn/prefer-import-meta-properties': 'error',
  'unicorn/prefer-includes': 'error',
  'unicorn/prefer-math-trunc': 'error',
  'unicorn/prefer-modern-math-apis': 'error',
  'unicorn/prefer-node-protocol': 'error',
  'unicorn/prefer-object-from-entries': 'error',
  'unicorn/prefer-optional-catch-binding': 'error',
  'unicorn/prefer-regexp-test': 'error',
  'unicorn/prefer-set-has': 'error',
  'unicorn/prefer-spread': 'error',
  'unicorn/prefer-string-replace-all': 'error',
  'unicorn/prefer-string-slice': 'error',
};

/** @type {import('oxlint').DummyRuleMap} */
export const NUMERIC_SEPARATORS = {
  'unicorn/numeric-separators-style': [
    'error',
    {
      number: {
        minimumDigits: 5,
        groupLength: 3,
      },
      hexadecimal: {
        onlyIfContainsSeparator: true,
      },
      binary: {
        onlyIfContainsSeparator: true,
      },
      octal: {
        onlyIfContainsSeparator: true,
      },
    },
  ],
};
