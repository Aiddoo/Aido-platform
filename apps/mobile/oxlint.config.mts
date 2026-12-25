import { defineConfig } from 'oxlint';

import rootConfig from '../../oxlint.config.mts';

export default defineConfig({
  extends: [rootConfig],
  plugins: ['import', 'typescript', 'unicorn', 'node', 'react', 'jest', 'promise'],
  categories: {
    correctness: 'error',
  },
  ignorePatterns: [
    '**/*.generated.*',
    'assets/**',
    '.agents/**',
    '.claude/skills/**',
    'dist/**',
    'coverage/**',
    'uniwind-types.d.ts',
  ],
  rules: {
    'eslint/curly': ['error', 'all'],
    'eslint/no-void': 'error',
    'react/rules-of-hooks': 'error',
    'react/exhaustive-deps': 'error',
    // 루트 AGENTS 공통 규칙(`#` 비공개만, 생성자 파라미터 프로퍼티 금지)을 앱에도 건다. 중첩 삼항 금지는 루트가 건다
    'aido/no-member-accessibility': 'error',
    'typescript/parameter-properties': ['error', { prefer: 'class-property' }],
  },
  overrides: [
    {
      // 현대 문법은 Hermes V1에 있는 것만 건다. 스크립트·Maestro는 Node 도구라 따로 고친다
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}', 'jest.setup.ts'],
      rules: {
        'aido/no-abbreviation': 'error',
        'unicorn/no-array-for-each': 'error',
        'unicorn/prefer-string-replace-all': 'error',
        'unicorn/no-array-reverse': 'error',
        'eslint/prefer-object-spread': 'error',
        'unicorn/prefer-set-has': 'error',
        'unicorn/prefer-at': 'error',
        'unicorn/prefer-node-protocol': 'error',
        'unicorn/prefer-includes': 'error',
        'unicorn/prefer-array-find': 'error',
        'unicorn/prefer-array-some': 'error',
        'unicorn/prefer-array-flat': 'error',
        'unicorn/prefer-array-flat-map': 'error',
        'unicorn/prefer-object-from-entries': 'error',
        'unicorn/prefer-date-now': 'error',
        'unicorn/prefer-regexp-test': 'error',
        'unicorn/prefer-optional-catch-binding': 'error',
        'unicorn/prefer-math-trunc': 'error',
        'unicorn/prefer-modern-math-apis': 'error',
        'eslint/prefer-object-has-own': 'error',
      },
    },
    {
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
      rules: {
        'eslint/no-console': 'error',
      },
    },
    {
      files: [
        'src/shared/infra/logger/**',
        'src/shared/infra/error-reporter/console-error-reporter.ts',
        'src/shared/infra/analytics/console-analytics.ts',
        '**/*.test.{ts,tsx}',
      ],
      rules: {
        'eslint/no-console': 'off',
      },
    },
    {
      files: ['**/*.test.{ts,tsx}', 'src/testing/**', 'jest.setup.ts'],
      rules: {
        // 테스트도 운영 코드와 같은 타입 안전 규칙이다. 루트의 테스트 완화가 extends로 들어오므로 다시 적는다
        'typescript/no-explicit-any': 'error',
        'typescript/ban-ts-comment': [
          'error',
          {
            'ts-expect-error': true,
            'ts-ignore': true,
            'ts-nocheck': true,
          },
        ],
        'jest/consistent-test-it': [
          'error',
          {
            fn: 'it',
            withinDescribe: 'it',
          },
        ],
        'jest/expect-expect': [
          'error',
          {
            assertFunctionNames: ['expect', 'expectStatus', 'expectSignedIn'],
          },
        ],
        'jest/no-focused-tests': 'error',
        'jest/no-disabled-tests': 'error',
        'jest/no-identical-title': 'error',
        'jest/no-standalone-expect': 'error',
        'jest/prefer-to-be': 'error',
        'jest/prefer-to-have-length': 'error',
      },
    },
    {
      files: ['index.ts'],
      rules: {
        'typescript/consistent-type-imports': 'off',
      },
    },
    {
      files: ['src/**', 'app/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'heroui-native',
                importNames: [
                  'Avatar',
                  'BottomSheet',
                  'Button',
                  'Checkbox',
                  'Input',
                  'Text',
                  'TextArea',
                ],
                message:
                  'heroui-native의 같은 이름 대신 @src/shared/ui의 부품을 씁니다. 앱 안에서 같은 이름은 하나의 뜻만 갖습니다.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/**', 'app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'heroui-native',
                importNames: [
                  'Avatar',
                  'BottomSheet',
                  'Button',
                  'Checkbox',
                  'Input',
                  'Text',
                  'TextArea',
                ],
                message:
                  'heroui-native의 같은 이름 대신 @src/shared/ui의 부품을 씁니다. 앱 안에서 같은 이름은 하나의 뜻만 갖습니다.',
              },
              {
                name: 'react-native',
                importNames: ['Image', 'ActivityIndicator'],
                message:
                  'react-native의 Image 대신 @src/shared/ui의 Image를, ActivityIndicator 대신 heroui-native의 Spinner를 씁니다.',
              },
              {
                name: 'react-hook-form',
                importNames: ['FormProvider', 'useFormContext'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
            ],
            patterns: [
              {
                regex: '/di-context$',
                importNames: ['DIContext'],
                message:
                  'DIContext는 src/testing의 Skia mock만 값을 비우려고 읽습니다. 앱 코드는 di-context의 use{X} 훅으로 꺼내세요(직접 읽으면 누락 검사를 건너뜁니다).',
              },
              {
                regex: '^@src/shared/ui$|/form-field$',
                importNames: ['FormField'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'heroui-native',
                importNames: [
                  'Avatar',
                  'BottomSheet',
                  'Button',
                  'Checkbox',
                  'Input',
                  'Text',
                  'TextArea',
                ],
                message:
                  'heroui-native의 같은 이름 대신 @src/shared/ui의 부품을 씁니다. 앱 안에서 같은 이름은 하나의 뜻만 갖습니다.',
              },
              {
                name: 'react-native',
                importNames: ['Image', 'ActivityIndicator'],
                message:
                  'react-native의 Image 대신 @src/shared/ui의 Image를, ActivityIndicator 대신 heroui-native의 Spinner를 씁니다.',
              },
              {
                name: 'react-hook-form',
                importNames: ['FormProvider', 'useFormContext'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
            ],
            patterns: [
              {
                regex: '/di-context$',
                importNames: ['DIContext'],
                message:
                  'DIContext는 src/testing의 Skia mock만 값을 비우려고 읽습니다. 앱 코드는 di-context의 use{X} 훅으로 꺼내세요(직접 읽으면 누락 검사를 건너뜁니다).',
              },
              {
                regex: '^@src/shared/ui$|/form-field$',
                importNames: ['FormField'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
              {
                regex: '(?:^@src/|/)shared/storage/use-stored-value$',
                importNames: ['useStoredValueIn'],
                message:
                  'useStoredValueIn은 DI 위 설정 Provider만 저장소를 직접 넘겨 씁니다. 기기 값은 schemas/{name}-storage.schema.ts의 저장 값 정의를 useStoredValue로 구독하세요.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/features/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'heroui-native',
                importNames: [
                  'Avatar',
                  'BottomSheet',
                  'Button',
                  'Checkbox',
                  'Input',
                  'Text',
                  'TextArea',
                ],
                message:
                  'heroui-native의 같은 이름 대신 @src/shared/ui의 부품을 씁니다. 앱 안에서 같은 이름은 하나의 뜻만 갖습니다.',
              },
              {
                name: 'react-native',
                importNames: ['Image', 'ActivityIndicator'],
                message:
                  'react-native의 Image 대신 @src/shared/ui의 Image를, ActivityIndicator 대신 heroui-native의 Spinner를 씁니다.',
              },
              {
                name: 'react-hook-form',
                importNames: ['FormProvider', 'useFormContext'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
            ],
            patterns: [
              {
                regex: '/di-context$',
                importNames: ['DIContext'],
                message:
                  'DIContext는 src/testing의 Skia mock만 값을 비우려고 읽습니다. 앱 코드는 di-context의 use{X} 훅으로 꺼내세요(직접 읽으면 누락 검사를 건너뜁니다).',
              },
              {
                regex: '^@src/shared/ui$|/form-field$',
                importNames: ['FormField'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
              {
                regex: '(?:^@src/|/)shared/storage/use-stored-value$',
                importNames: ['useStoredValueIn'],
                message:
                  'useStoredValueIn은 DI 위 설정 Provider만 저장소를 직접 넘겨 씁니다. 기기 값은 schemas/{name}-storage.schema.ts의 저장 값 정의를 useStoredValue로 구독하세요.',
              },
              {
                regex:
                  '(?:^@src/|/)(?:shared/di/shared-di-context|bootstrap/providers/di-context)$',
                importNames: ['useAnalytics'],
                message: 'feature는 useAnalytics를 직접 쓰지 않습니다. useTrack을 쓰세요.',
              },
              {
                regex: '(?:^@src/|/)(?:core/errors/api-error|shared/errors)$',
                importNames: ['isApiError'],
                message:
                  '서버 오류는 domains/{feature}.error.ts의 이름 있는 판별 함수로만 읽으세요. isApiError와 hasCode를 이 파일에서 직접 쓰지 않습니다.',
              },
              {
                regex: '(?:^@src/|/)(?:core/errors/result|shared/errors)$',
                importNames: ['isCodedError'],
                message:
                  '코드 판별은 domains/{feature}.error.ts의 이름 있는 판별 함수로만 하세요. 예상한 오류인지는 shared/errors의 classifyError로 봅니다.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/features/**/*.error.ts'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'heroui-native',
                importNames: [
                  'Avatar',
                  'BottomSheet',
                  'Button',
                  'Checkbox',
                  'Input',
                  'Text',
                  'TextArea',
                ],
                message:
                  'heroui-native의 같은 이름 대신 @src/shared/ui의 부품을 씁니다. 앱 안에서 같은 이름은 하나의 뜻만 갖습니다.',
              },
              {
                name: 'react-native',
                importNames: ['Image', 'ActivityIndicator'],
                message:
                  'react-native의 Image 대신 @src/shared/ui의 Image를, ActivityIndicator 대신 heroui-native의 Spinner를 씁니다.',
              },
              {
                name: 'react-hook-form',
                importNames: ['FormProvider', 'useFormContext'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
            ],
            patterns: [
              {
                regex: '/di-context$',
                importNames: ['DIContext'],
                message:
                  'DIContext는 src/testing의 Skia mock만 값을 비우려고 읽습니다. 앱 코드는 di-context의 use{X} 훅으로 꺼내세요(직접 읽으면 누락 검사를 건너뜁니다).',
              },
              {
                regex: '^@src/shared/ui$|/form-field$',
                importNames: ['FormField'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
              {
                regex: '(?:^@src/|/)shared/storage/use-stored-value$',
                importNames: ['useStoredValueIn'],
                message:
                  'useStoredValueIn은 DI 위 설정 Provider만 저장소를 직접 넘겨 씁니다. 기기 값은 schemas/{name}-storage.schema.ts의 저장 값 정의를 useStoredValue로 구독하세요.',
              },
              {
                regex:
                  '(?:^@src/|/)(?:shared/di/shared-di-context|bootstrap/providers/di-context)$',
                importNames: ['useAnalytics'],
                message: 'feature는 useAnalytics를 직접 쓰지 않습니다. useTrack을 쓰세요.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/shared/ui/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'react-native',
                importNames: ['Image', 'ActivityIndicator'],
                message:
                  'react-native의 Image 대신 @src/shared/ui의 Image를, ActivityIndicator 대신 heroui-native의 Spinner를 씁니다.',
              },
              {
                name: 'react-hook-form',
                importNames: ['FormProvider', 'useFormContext'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
            ],
            patterns: [
              {
                regex: '/di-context$',
                importNames: ['DIContext'],
                message:
                  'DIContext는 src/testing의 Skia mock만 값을 비우려고 읽습니다. 앱 코드는 di-context의 use{X} 훅으로 꺼내세요(직접 읽으면 누락 검사를 건너뜁니다).',
              },
              {
                regex: '^@src/shared/ui$|/form-field$',
                importNames: ['FormField'],
                message:
                  '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
              },
            ],
          },
        ],
      },
    },
    {
      files: [
        'src/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        'src/**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'heroui-native',
                importNames: [
                  'Avatar',
                  'BottomSheet',
                  'Button',
                  'Checkbox',
                  'Input',
                  'Text',
                  'TextArea',
                ],
                message:
                  'heroui-native의 같은 이름 대신 @src/shared/ui의 부품을 씁니다. 앱 안에서 같은 이름은 하나의 뜻만 갖습니다.',
              },
              {
                name: '@tanstack/react-query',
                importNames: ['QueryClient'],
                allowTypeImports: true,
                message:
                  '테스트에서 new QueryClient를 직접 만들지 말고 @src/testing의 createTestQueryClient를 쓰세요. 각 테스트가 만들면 정리 타이머가 남아 Jest 종료를 붙잡습니다.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/shared/ui/**/*.{spec,test}.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: '@tanstack/react-query',
                importNames: ['QueryClient'],
                allowTypeImports: true,
                message:
                  '테스트에서 new QueryClient를 직접 만들지 말고 @src/testing의 createTestQueryClient를 쓰세요. 각 테스트가 만들면 정리 타이머가 남아 Jest 종료를 붙잡습니다.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/testing/query-client.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'heroui-native',
                importNames: [
                  'Avatar',
                  'BottomSheet',
                  'Button',
                  'Checkbox',
                  'Input',
                  'Text',
                  'TextArea',
                ],
                message:
                  'heroui-native의 같은 이름 대신 @src/shared/ui의 부품을 씁니다. 앱 안에서 같은 이름은 하나의 뜻만 갖습니다.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/**', 'app/**'],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            property: 'toSorted',
            message:
              'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
          },
          {
            object: 'Array',
            property: 'fromAsync',
            message:
              'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
          },
        ],
      },
    },
    {
      files: ['src/**', 'app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            property: 'toSorted',
            message:
              'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
          },
          {
            object: 'Array',
            property: 'fromAsync',
            message:
              'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
          },
          {
            object: 'Promise',
            property: 'withResolvers',
            message:
              '앱의 Hermes에서 확인하지 않은 API라 테스트 도구에서만 씁니다. new Promise로 resolve를 받으세요.',
          },
          {
            object: 'Platform',
            property: 'OS',
            message:
              'Platform.OS는 운영 빌드에서만 글자로 바뀌어, 개발 빌드에서도 바뀌는 process.env.EXPO_OS 하나로 씁니다.',
          },
          {
            object: 'router',
            property: 'setParams',
            message:
              'router.setParams는 use-*-params.ts 훅과 공용 훅에서만 부릅니다. useRouteParams의 setParams를 쓰세요.',
          },
          {
            object: 'Alert',
            property: 'alert',
            message: 'Alert.alert 대신 useConfirmDialog를 씁니다.',
          },
          {
            object: 'Object',
            property: 'assign',
            message:
              'Object.assign을 쓰지 않습니다. 네임스페이스 조각은 X.Part = function Part로 달고, 객체 합치기는 펼침({ ...a, ...b })으로 씁니다.',
          },
          {
            object: 'z',
            property: 'nativeEnum',
            message: 'Zod 4에서 z.nativeEnum은 옛 문법입니다. z.enum을 씁니다.',
          },
          {
            property: 'passthrough',
            message: 'Zod 4에서 .passthrough()는 옛 문법입니다. z.looseObject를 씁니다.',
          },
          {
            property: 'superRefine',
            message: 'Zod 4에서 .superRefine()은 옛 문법입니다. .refine()이나 .check()를 씁니다.',
          },
          {
            property: 'strip',
            message: 'Zod 4의 z.object는 모르는 키를 이미 버립니다. .strip()을 쓰지 않습니다.',
          },
        ],
      },
    },
    {
      files: ['src/features/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            property: 'toSorted',
            message:
              'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
          },
          {
            object: 'Array',
            property: 'fromAsync',
            message:
              'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
          },
          {
            object: 'Promise',
            property: 'withResolvers',
            message:
              '앱의 Hermes에서 확인하지 않은 API라 테스트 도구에서만 씁니다. new Promise로 resolve를 받으세요.',
          },
          {
            object: 'Platform',
            property: 'OS',
            message:
              'Platform.OS는 운영 빌드에서만 글자로 바뀌어, 개발 빌드에서도 바뀌는 process.env.EXPO_OS 하나로 씁니다.',
          },
          {
            object: 'router',
            property: 'setParams',
            message:
              'router.setParams는 use-*-params.ts 훅과 공용 훅에서만 부릅니다. useRouteParams의 setParams를 쓰세요.',
          },
          {
            object: 'Alert',
            property: 'alert',
            message: 'Alert.alert 대신 useConfirmDialog를 씁니다.',
          },
          {
            object: 'Object',
            property: 'assign',
            message:
              'Object.assign을 쓰지 않습니다. 네임스페이스 조각은 X.Part = function Part로 달고, 객체 합치기는 펼침({ ...a, ...b })으로 씁니다.',
          },
          {
            object: 'z',
            property: 'nativeEnum',
            message: 'Zod 4에서 z.nativeEnum은 옛 문법입니다. z.enum을 씁니다.',
          },
          {
            property: 'passthrough',
            message: 'Zod 4에서 .passthrough()는 옛 문법입니다. z.looseObject를 씁니다.',
          },
          {
            property: 'superRefine',
            message: 'Zod 4에서 .superRefine()은 옛 문법입니다. .refine()이나 .check()를 씁니다.',
          },
          {
            property: 'strip',
            message: 'Zod 4의 z.object는 모르는 키를 이미 버립니다. .strip()을 쓰지 않습니다.',
          },
          {
            property: 'hasCode',
            message:
              '서버 오류는 domains/{feature}.error.ts의 이름 있는 판별 함수로만 읽으세요. isApiError와 hasCode를 이 파일에서 직접 쓰지 않습니다.',
          },
          {
            object: 'Keyboard',
            property: 'addListener',
            message:
              '키보드 위치는 react-native-keyboard-controller로 따라갑니다. Keyboard.addListener 타이밍으로 흉내 내지 않습니다(docs/architecture/ui.md).',
          },
        ],
      },
    },
    {
      files: ['src/features/**/*.error.ts'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            property: 'toSorted',
            message:
              'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
          },
          {
            object: 'Array',
            property: 'fromAsync',
            message:
              'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
          },
          {
            object: 'Promise',
            property: 'withResolvers',
            message:
              '앱의 Hermes에서 확인하지 않은 API라 테스트 도구에서만 씁니다. new Promise로 resolve를 받으세요.',
          },
          {
            object: 'Platform',
            property: 'OS',
            message:
              'Platform.OS는 운영 빌드에서만 글자로 바뀌어, 개발 빌드에서도 바뀌는 process.env.EXPO_OS 하나로 씁니다.',
          },
          {
            object: 'router',
            property: 'setParams',
            message:
              'router.setParams는 use-*-params.ts 훅과 공용 훅에서만 부릅니다. useRouteParams의 setParams를 쓰세요.',
          },
          {
            object: 'Alert',
            property: 'alert',
            message: 'Alert.alert 대신 useConfirmDialog를 씁니다.',
          },
          {
            object: 'Object',
            property: 'assign',
            message:
              'Object.assign을 쓰지 않습니다. 네임스페이스 조각은 X.Part = function Part로 달고, 객체 합치기는 펼침({ ...a, ...b })으로 씁니다.',
          },
          {
            object: 'z',
            property: 'nativeEnum',
            message: 'Zod 4에서 z.nativeEnum은 옛 문법입니다. z.enum을 씁니다.',
          },
          {
            property: 'passthrough',
            message: 'Zod 4에서 .passthrough()는 옛 문법입니다. z.looseObject를 씁니다.',
          },
          {
            property: 'superRefine',
            message: 'Zod 4에서 .superRefine()은 옛 문법입니다. .refine()이나 .check()를 씁니다.',
          },
          {
            property: 'strip',
            message: 'Zod 4의 z.object는 모르는 키를 이미 버립니다. .strip()을 쓰지 않습니다.',
          },
        ],
      },
    },
    {
      files: ['src/shared/hooks/use-view.ts'],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            property: 'toSorted',
            message:
              'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
          },
          {
            object: 'Array',
            property: 'fromAsync',
            message:
              'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
          },
          {
            object: 'Promise',
            property: 'withResolvers',
            message:
              '앱의 Hermes에서 확인하지 않은 API라 테스트 도구에서만 씁니다. new Promise로 resolve를 받으세요.',
          },
          {
            object: 'Platform',
            property: 'OS',
            message:
              'Platform.OS는 운영 빌드에서만 글자로 바뀌어, 개발 빌드에서도 바뀌는 process.env.EXPO_OS 하나로 씁니다.',
          },
          {
            object: 'Alert',
            property: 'alert',
            message: 'Alert.alert 대신 useConfirmDialog를 씁니다.',
          },
          {
            object: 'Object',
            property: 'assign',
            message:
              'Object.assign을 쓰지 않습니다. 네임스페이스 조각은 X.Part = function Part로 달고, 객체 합치기는 펼침({ ...a, ...b })으로 씁니다.',
          },
          {
            object: 'z',
            property: 'nativeEnum',
            message: 'Zod 4에서 z.nativeEnum은 옛 문법입니다. z.enum을 씁니다.',
          },
          {
            property: 'passthrough',
            message: 'Zod 4에서 .passthrough()는 옛 문법입니다. z.looseObject를 씁니다.',
          },
          {
            property: 'superRefine',
            message: 'Zod 4에서 .superRefine()은 옛 문법입니다. .refine()이나 .check()를 씁니다.',
          },
          {
            property: 'strip',
            message: 'Zod 4의 z.object는 모르는 키를 이미 버립니다. .strip()을 쓰지 않습니다.',
          },
        ],
      },
    },
    {
      files: ['**/hooks/use-*-params.{ts,tsx}'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            property: 'toSorted',
            message:
              'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
          },
          {
            object: 'Array',
            property: 'fromAsync',
            message:
              'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
          },
          {
            object: 'Promise',
            property: 'withResolvers',
            message:
              '앱의 Hermes에서 확인하지 않은 API라 테스트 도구에서만 씁니다. new Promise로 resolve를 받으세요.',
          },
          {
            object: 'Platform',
            property: 'OS',
            message:
              'Platform.OS는 운영 빌드에서만 글자로 바뀌어, 개발 빌드에서도 바뀌는 process.env.EXPO_OS 하나로 씁니다.',
          },
          {
            object: 'Alert',
            property: 'alert',
            message: 'Alert.alert 대신 useConfirmDialog를 씁니다.',
          },
          {
            object: 'Object',
            property: 'assign',
            message:
              'Object.assign을 쓰지 않습니다. 네임스페이스 조각은 X.Part = function Part로 달고, 객체 합치기는 펼침({ ...a, ...b })으로 씁니다.',
          },
          {
            object: 'z',
            property: 'nativeEnum',
            message: 'Zod 4에서 z.nativeEnum은 옛 문법입니다. z.enum을 씁니다.',
          },
          {
            property: 'passthrough',
            message: 'Zod 4에서 .passthrough()는 옛 문법입니다. z.looseObject를 씁니다.',
          },
          {
            property: 'superRefine',
            message: 'Zod 4에서 .superRefine()은 옛 문법입니다. .refine()이나 .check()를 씁니다.',
          },
          {
            property: 'strip',
            message: 'Zod 4의 z.object는 모르는 키를 이미 버립니다. .strip()을 쓰지 않습니다.',
          },
          {
            object: 'z',
            property: 'object',
            message:
              'route 파라미터 스키마는 훅 파일이 아니라 schemas/{name}-params.schema.ts에 둡니다.',
          },
        ],
      },
    },
    {
      files: ['src/features/**/hooks/use-*-params.{ts,tsx}'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            property: 'toSorted',
            message:
              'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
          },
          {
            object: 'Array',
            property: 'fromAsync',
            message:
              'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
          },
          {
            object: 'Promise',
            property: 'withResolvers',
            message:
              '앱의 Hermes에서 확인하지 않은 API라 테스트 도구에서만 씁니다. new Promise로 resolve를 받으세요.',
          },
          {
            object: 'Platform',
            property: 'OS',
            message:
              'Platform.OS는 운영 빌드에서만 글자로 바뀌어, 개발 빌드에서도 바뀌는 process.env.EXPO_OS 하나로 씁니다.',
          },
          {
            object: 'Alert',
            property: 'alert',
            message: 'Alert.alert 대신 useConfirmDialog를 씁니다.',
          },
          {
            object: 'Object',
            property: 'assign',
            message:
              'Object.assign을 쓰지 않습니다. 네임스페이스 조각은 X.Part = function Part로 달고, 객체 합치기는 펼침({ ...a, ...b })으로 씁니다.',
          },
          {
            object: 'z',
            property: 'nativeEnum',
            message: 'Zod 4에서 z.nativeEnum은 옛 문법입니다. z.enum을 씁니다.',
          },
          {
            property: 'passthrough',
            message: 'Zod 4에서 .passthrough()는 옛 문법입니다. z.looseObject를 씁니다.',
          },
          {
            property: 'superRefine',
            message: 'Zod 4에서 .superRefine()은 옛 문법입니다. .refine()이나 .check()를 씁니다.',
          },
          {
            property: 'strip',
            message: 'Zod 4의 z.object는 모르는 키를 이미 버립니다. .strip()을 쓰지 않습니다.',
          },
          {
            property: 'hasCode',
            message:
              '서버 오류는 domains/{feature}.error.ts의 이름 있는 판별 함수로만 읽으세요. isApiError와 hasCode를 이 파일에서 직접 쓰지 않습니다.',
          },
          {
            object: 'Keyboard',
            property: 'addListener',
            message:
              '키보드 위치는 react-native-keyboard-controller로 따라갑니다. Keyboard.addListener 타이밍으로 흉내 내지 않습니다(docs/architecture/ui.md).',
          },
          {
            object: 'z',
            property: 'object',
            message:
              'route 파라미터 스키마는 훅 파일이 아니라 schemas/{name}-params.schema.ts에 둡니다.',
          },
        ],
      },
    },
    {
      files: ['src/**', 'app/**'],
      rules: {
        'aido/no-strict-nullish': 'error',
        'aido/range-comparison-order': 'error',
        'aido/predicate-name': 'error',
        'aido/icon-prop-name': 'error',
      },
    },
    {
      files: ['src/**/*.d.ts'],
      rules: {
        'aido/no-strict-nullish': 'off',
      },
    },
    {
      files: ['src/**/*.tsx', 'app/**/*.tsx'],
      rules: {
        'aido/spacing-props-with-classname': 'error',
      },
    },
    {
      // 간격 규격(docs/design.md#간격)
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
      excludeFiles: ['**/*.test.{ts,tsx}', '**/__tests__/**', 'src/testing/**'],
      rules: {
        'aido/spacing-scale': [
          'error',
          {
            allowed: [
              0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 80, 96,
            ],
          },
        ],
        'aido/no-arbitrary-spacing-class': 'error',
        'aido/one-spacing-notation': ['error', { ignoreClassNameFrom: ['heroui-native'] }],
      },
    },
    {
      // Android 15 시스템 바 색 API(docs/build-and-release.md)
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}', 'app.config.ts', 'plugins/*.js'],
      rules: {
        'aido/no-system-bar-color': 'error',
      },
    },
    {
      files: ['src/**'],
      rules: {
        'react/forbid-component-props': [
          'error',
          {
            forbid: [
              {
                propName: 'isChecked',
                disallowedFor: ['TodoRow.Checkbox'],
                message:
                  'TodoRow.Checkbox는 HeroUI Checkbox의 isSelected/onSelectedChange 계약을 그대로 사용해야 합니다.',
              },
              {
                propName: 'onCheckedChange',
                disallowedFor: ['TodoRow.Checkbox'],
                message:
                  'TodoRow.Checkbox는 HeroUI Checkbox의 isSelected/onSelectedChange 계약을 그대로 사용해야 합니다.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/**', 'app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/function-declaration': 'error',
        'aido/policy-facade': 'error',
        'aido/function-name': 'error',
        'aido/type-name': 'error',
        'aido/worklet-param-default': 'error',
        'aido/no-render-call': 'error',
        'aido/tabs-label-text': 'error',
        'aido/form-shape': 'error',
        'aido/no-role-comparison': 'error',
        'aido/query-key-location': 'error',
        'aido/namespace-function-name': 'error',
        'aido/no-destructured-search-params': 'error',
        'aido/no-class-method': 'error',
        'aido/no-object-method-shorthand': 'error',
        'aido/dto-alias': 'error',
        'aido/time-constant-unit': 'error',
        'aido/no-return-type-of-hook': 'error',
        'aido/query-data-alias': 'error',
        'aido/logger-event-constant': 'error',
        'aido/no-tracking-in-effect': 'error',
        'react/forbid-elements': [
          'error',
          {
            forbid: [
              {
                element: 'Chip.Label',
                message: 'Chip.Label은 앱 글꼴을 따르지 않습니다. 글자는 자식 <Text>로 넣으세요.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/**/*.d.ts'],
      rules: {
        'aido/function-declaration': 'off',
      },
    },
    {
      files: ['src/**/domains/**'],
      rules: {
        'aido/no-role-comparison': 'off',
      },
    },
    {
      files: ['src/features/**', 'app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        // 위치·틀만 말하는 이름. 옵션이 기본 목록을 대신하므로 기본 10개(Body~Wrappers)도 함께 적는다
        'aido/component-name': [
          'error',
          {
            suffixes: [
              'Body',
              'Bodies',
              'Frame',
              'Frames',
              'Section',
              'Sections',
              'Block',
              'Blocks',
              'Wrapper',
              'Wrappers',
              'Detail',
              'Details',
              'Content',
              'Contents',
              'Panel',
              'Panels',
              'Area',
              'Areas',
              'Info',
              'Inner',
            ],
            standaloneNames: ['Header', 'Footer'],
          },
        ],
      },
    },
    {
      files: ['src/shared/**/*.{ts,tsx}'],
      excludeFiles: ['**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}', '**/__tests__/**'],
      rules: {
        // allowNames는 shared/ui 카탈로그가 정한 이름(heroui와 같은 TextArea, 칸 영역 PaneArea)이다
        'aido/component-name': [
          'error',
          {
            suffixes: [
              'Body',
              'Bodies',
              'Frame',
              'Frames',
              'Section',
              'Sections',
              'Block',
              'Blocks',
              'Wrapper',
              'Wrappers',
              'Detail',
              'Details',
              'Content',
              'Contents',
              'Panel',
              'Panels',
              'Area',
              'Areas',
              'Info',
              'Inner',
            ],
            standaloneNames: ['Header', 'Footer'],
            allowNames: [
              'ReadableContent',
              'MenuContent',
              'HintPopoverContent',
              'TextArea',
              'BottomSheetTextArea',
              'PaneArea',
              'MeasuredPaneArea',
            ],
          },
        ],
      },
    },
    {
      files: ['src/**/domains/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/no-this-outside-class': 'error',
      },
    },
    {
      files: ['src/**', 'app/**'],
      excludeFiles: ['src/**/domains/**'],
      rules: {
        'aido/policy-location': 'error',
      },
    },
    {
      files: ['src/**/*.model.ts'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/model-exports': 'error',
      },
    },
    {
      // 테스트에서도 메서드를 값으로 넘기면 this가 끊긴다
      files: ['src/**', 'app/**'],
      rules: {
        'aido/no-unbound-policy-method': 'error',
      },
    },
    {
      files: ['src/**/queries/*.mutations.ts'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/type-name': [
          'error',
          {
            suffixes: ['FormInput', 'Params', 'Args'],
          },
        ],
      },
    },
    {
      files: ['src/**/queries/*.mutations.{ts,tsx}'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/mutation-error-feedback': 'error',
      },
    },
    {
      // 서버 오류의 상태·details·5xx 코드는 *.error.ts의 이름 있는 판별 함수로만 읽는다
      files: ['src/features/**', 'app/**'],
      excludeFiles: [
        'src/features/**/*.error.ts',
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
      ],
      rules: {
        'aido/no-error-field-access': 'error',
      },
    },
    {
      files: ['app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/route-params-guard': 'error',
      },
    },
    {
      files: ['src/features/**/*-card.tsx', 'src/shared/ui/**/*-card.tsx'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/card-uses-heroui-card': 'error',
      },
    },
    {
      files: ['src/features/**/components/**'],
      rules: {
        'aido/my-page-menu-navigation': 'error',
      },
    },
    {
      files: [
        'src/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        'src/**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/no-jest-module-mock': 'error',
      },
    },
    {
      files: ['src/shared/infra/**/*.{spec,test}.{ts,tsx}'],
      rules: {
        'aido/no-jest-module-mock': [
          'error',
          {
            allowPackages: true,
          },
        ],
      },
    },
    {
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
      excludeFiles: [
        'src/shared/ui/index.ts',
        'src/shared/{i18n,errors,analytics}/index.ts',
        'src/shared/infra/{analytics,logger}/index.ts',
        'src/bootstrap/providers/di-context.tsx',
        'src/testing/**',
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
      ],
      rules: {
        'aido/no-re-export': [
          'error',
          {
            checkDefaultExport: true,
          },
        ],
      },
    },
    {
      files: ['src/features/engagement/comment/**', 'app/?app?/todo/?todoId?/**'],
      rules: {
        'aido/no-router-push': 'error',
      },
    },
    {
      // 원시 setParams는 params 훅에서만 꺼낸다
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
      excludeFiles: [
        '**/hooks/use-*-params.{ts,tsx}',
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/route-setter-location': 'error',
      },
    },
    {
      files: ['src/features/engagement/comment/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}'],
      excludeFiles: [
        'src/features/engagement/comment/queries/*-query-keys.test.ts',
        'src/features/engagement/comment/queries/*-cache.test.ts',
        'src/features/engagement/comment/domains/**',
        'src/features/engagement/comment/apis/**',
        'src/features/engagement/comment/schemas/**',
        'src/features/engagement/comment/utils/**',
        'src/features/engagement/comment/components/**',
        'src/features/engagement/comment/hooks/use-todo-comment-{expansion,reveal}.test.tsx',
        'src/features/engagement/comment/__tests__/**',
      ],
      rules: {
        'aido/todo-comment-test-location': 'error',
      },
    },
    {
      // 펼친 묶음·강조 Provider 짝은 hooks/에 두고, 다시 그리는 범위를 renderScreen으로 확인한다
      files: [
        'src/features/engagement/comment/components/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        'src/features/engagement/comment/hooks/use-todo-comment-{expansion,reveal}.test.tsx',
        'src/features/engagement/comment/__tests__/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
      ],
      rules: {
        'aido/todo-comment-test-location': [
          'error',
          {
            allowRenderScreen: true,
          },
        ],
      },
    },
    {
      files: [
        'src/features/engagement/comment/queries/*-query-keys.test.ts',
        'src/features/engagement/comment/queries/*-cache.test.ts',
        'src/features/engagement/comment/domains/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        'src/features/engagement/comment/apis/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        'src/features/engagement/comment/schemas/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        'src/features/engagement/comment/utils/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
      ],
      rules: {
        'aido/todo-comment-test-purity': 'error',
      },
    },
    // 앱 구조 규칙(docs/architecture/guardrails.md). 켜는 블록 뒤의 "래칫" off 블록은 아직 고치지 않은 기능 폴더다.
    // 기능 층이 그 폴더의 위반을 고치면 그 줄을 지운다. 새 폴더는 처음부터 켜진다
    {
      files: ['src/**', 'app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/error-boundary-fallback': 'error',
        'aido/forward-on-press': 'error',
        'aido/namespace-part-name': 'error',
        'aido/no-inline-query-options': 'error',
        'aido/no-route-id-props': 'error',
        'aido/policy-model-parameter': 'error',
        'aido/props-interface': 'error',
      },
    },
    {
      files: ['src/**/*.model.ts'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/model-function-exports': 'error',
      },
    },
    {
      files: ['src/features/**/components/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/form-owner': 'error',
        'aido/component-outer-spacing': 'error',
      },
    },
    {
      files: ['app/**', 'src/features/**/components/**', 'src/**/hooks/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/no-module-router': 'error',
      },
    },
    {
      // 시트를 닫거나 시트 props를 이어야 하는 시트 fallback과, 시트 슬롯 안에서 시트를 닫아야 하는 줄(할 일 감사 요약)은 인라인 함수로 둔다
      files: [
        'src/shared/ui/route-bottom-sheet/route-bottom-sheet.tsx',
        'src/features/assistant/suggestion/components/suggestion-category-bottom-sheet.tsx',
        'src/features/planning/todo-import/hooks/use-open-category-target-sheet.tsx',
        'src/features/social/invite/components/invite-welcome-bottom-sheet.tsx',
        'src/features/social/nudge/components/nudge-thanks-bottom-sheet.tsx',
        'src/features/social/nudge/components/todo-thanks-summary.tsx',
      ],
      rules: {
        'aido/error-boundary-fallback': 'off',
      },
    },
    {
      // 래칫
      files: ['src/shared/ui/steps/**'],
      rules: {
        'aido/namespace-part-name': 'off',
      },
    },
    {
      // 래칫
      files: ['src/bootstrap/**'],
      rules: {
        'aido/no-inline-query-options': 'off',
      },
    },
    {
      // 래칫
      files: ['src/shared/draft/draft.model.ts'],
      rules: {
        'aido/model-function-exports': 'off',
      },
    },
    {
      // 래칫
      files: ['src/shared/domains/completion-rate.model.ts', 'src/shared/draft/draft.model.ts'],
      rules: {
        'aido/model-exports': 'off',
      },
    },
    // 규칙이 처음 나오는 블록이 켜는 자리이고 뒤따르는 같은 규칙의 off 블록은 허용 경로다.
    {
      files: ['src/**', 'app/**'],
      excludeFiles: [
        '**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        '**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'aido/query-client-location': 'error',
        'aido/storage-key-location': 'error',
        'aido/http-status-literal': 'error',
        'aido/app-state-location': 'error',
        'aido/back-handler-location': 'error',
        'aido/no-classname-concat': 'error',
        'aido/shared-value-accessor': 'error',
        'aido/menu-item-title-text': 'error',
      },
    },
    {
      files: ['src/**/queries/*-cache.ts', 'src/bootstrap/**', 'src/shared/query/**'],
      rules: {
        'aido/query-client-location': 'off',
      },
    },
    {
      // shared 모듈은 역할 폴더 없이 *.repository.ts가 저장소다(shared/draft)
      files: [
        'src/**/schemas/*-storage.schema.ts',
        'src/**/repositories/**',
        'src/shared/**/*.repository.ts',
        'src/shared/storage/**',
      ],
      rules: {
        'aido/storage-key-location': 'off',
      },
    },
    {
      files: ['src/shared/infra/http/**'],
      rules: {
        'aido/http-status-literal': 'off',
      },
    },
    {
      files: ['src/shared/infra/**'],
      rules: {
        'aido/app-state-location': 'off',
      },
    },
    {
      files: ['src/shared/hooks/use-android-back-handler.ts'],
      rules: {
        'aido/back-handler-location': 'off',
      },
    },
    {
      files: [
        'src/**/apis/**',
        'src/**/services/**',
        'src/**/repositories/**',
        'src/**/stores/**',
        'src/**/*.mapper.ts',
        'src/**/*.model.ts',
        'src/**/*-cache.ts',
      ],
      excludeFiles: ['**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}', '**/__tests__/**'],
      rules: {
        'aido/track-location': 'error',
      },
    },
    {
      files: ['src/**/domains/*.model.ts', 'src/**/*.mapper.ts'],
      excludeFiles: ['**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}', '**/__tests__/**'],
      rules: {
        'aido/no-clock-read': 'error',
      },
    },
    {
      // 보기마다 한 번을 지키는 공용 장치 둘만 효과에서 보낸다
      files: ['src/shared/analytics/use-track-view.ts', 'src/shared/hooks/use-screen-tracking.ts'],
      rules: {
        'aido/no-tracking-in-effect': 'off',
      },
    },
    {
      files: ['src/**/*log-events.ts'],
      excludeFiles: ['**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}', '**/__tests__/**'],
      rules: {
        'aido/log-event-key': 'error',
      },
    },
    {
      files: ['src/**/constants/*.events.ts', 'src/shared/analytics/event-map.ts'],
      rules: {
        'aido/analytics-event-catalog': [
          'error',
          {
            // GA 대시보드가 보는 기존 이름. 바꿀 때는 별칭 기간을 두고 여기서 지운다
            frozenNames: [
              'ai_parse_used',
              'ai_suggestion_acted',
              'auth_login',
              'auth_logout',
              'auth_signup',
              'auth_social_linked',
              'auth_social_unlinked',
              'badge_opened_from_notification',
              'badge_share_attempted',
              'category_delete_cancelled',
              'category_reordered',
              'content_reported',
              'feature_action_success',
              'feature_card_cta',
              'feature_hub_impression',
              'friend_removed',
              'friend_reordered',
              'friend_request_accepted',
              'friend_request_cancelled',
              'friend_request_rejected',
              'friend_request_sent',
              'invite_link_shared',
              'invite_redeemed',
              'memo_converted_to_todo',
              'memo_converted_to_todos',
              'nudge_replied',
              'nudge_sent',
              'nudge_thanks_sent',
              'paywall_plan_selected',
              'profile_edited',
              'purchase_cancelled',
              'remind_nudge_sent',
              'session_expired',
              'subscription_restored',
              'subscription_started',
              'todo_comment_liked',
              'todo_comment_replies_expanded',
              'todo_comment_reply_started',
              'todo_comment_sorted',
              'todo_edited',
              'todo_item_added',
              'todo_item_reordered',
              'todo_reordered',
              'todo_series_edited',
              'todo_series_stopped',
              'user_blocked',
              'user_unblocked',
              'voice_capture_finished',
              'voice_capture_resumed',
              'voice_capture_started',
              'voice_note_key_point_played',
              'voice_plan_applied',
              'voice_plan_generated',
              'voice_recognizer_stalled',
              'weather_location_permission_result',
              'weather_location_registered',
              'weather_reschedule_applied',
              'weather_reschedule_undone',
              'whats_new_cta_pressed',
            ],
            // source·surface 값은 shared/analytics/event-vocabulary.ts 한 곳에서 고른다
            vocabularyParams: { source: 'AnalyticsSource', surface: 'AnalyticsSurface' },
          },
        ],
      },
    },
    {
      files: [
        'src/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
        'src/**/__tests__/**',
        'src/testing/**',
      ],
      rules: {
        'jest/no-restricted-jest-methods': [
          'error',
          {
            useFakeTimers:
              'fake timer는 setupFakeTimersPerTest(config)로만 켭니다. 화면을 내리고 남은 타이머를 흘린 뒤 진짜 타이머로 되돌립니다.',
            useRealTimers:
              '진짜 타이머로 되돌리는 일은 setupFakeTimersPerTest의 afterEach가 합니다. 바로 부르면 화면을 내릴 때 생긴 타이머가 남습니다.',
          },
        ],
        'jest/no-restricted-matchers': [
          'error',
          {
            toMatchSnapshot:
              '스냅숏을 쓰지 않습니다. 사용자 결과(문구·동작·캐시 상태)를 단언합니다.',
            toMatchInlineSnapshot:
              '스냅숏을 쓰지 않습니다. 사용자 결과(문구·동작·캐시 상태)를 단언합니다.',
            toThrowErrorMatchingSnapshot: '스냅숏을 쓰지 않습니다. 오류 종류·코드를 단언합니다.',
            toThrowErrorMatchingInlineSnapshot:
              '스냅숏을 쓰지 않습니다. 오류 종류·코드를 단언합니다.',
          },
        ],
        'aido/test-spy-target': 'error',
        'aido/no-real-sleep': 'error',
        'aido/no-style-assertion': 'error',
        'aido/test-gwt-comments': 'error',
        'aido/await-fire-event': 'error',
      },
    },
    {
      files: ['src/testing/timers.ts'],
      rules: {
        'jest/no-restricted-jest-methods': 'off',
      },
    },
  ],
});
