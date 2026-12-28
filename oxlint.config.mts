import { join } from 'node:path';

import { defineConfig } from 'oxlint';

import { RAW_SQL_FILES, SERVER_TEST_FILES } from './tooling/oxlint-plugin-aido/config/globs.mjs';
import { MODERN_SYNTAX } from './tooling/oxlint-plugin-aido/config/modern-syntax.mjs';
import {
  RESTRICTED_SERVER_GLOBALS,
  restrictedImports,
  restrictedProperties,
} from './tooling/oxlint-plugin-aido/config/restrictions.mjs';
import { VITEST_RULES } from './tooling/oxlint-plugin-aido/config/vitest.mjs';

export default defineConfig({
  plugins: ['import', 'typescript', 'unicorn', 'node'],
  jsPlugins: [join(import.meta.dirname, 'tooling/oxlint-plugin-aido/index.mjs')],
  categories: {
    correctness: 'error',
  },
  options: {
    denyWarnings: true,
    reportUnusedDisableDirectives: 'error',
  },
  ignorePatterns: ['**/dist/**', '**/build/**', '**/coverage/**'],
  rules: {
    'eslint/eqeqeq': [
      'error',
      'always',
      {
        null: 'ignore',
      },
    ],
    'eslint/curly': ['error', 'all'],
    'aido/disable-needs-reason': 'error',
    'eslint/no-nested-ternary': 'error',
    // memo(function Item() {})처럼 이름을 남기려고 감싼 함수는 통과한다
    'eslint/prefer-arrow-callback': ['error', { allowNamedFunctions: true }],
    'eslint/arrow-body-style': ['error', 'as-needed'],
    'eslint/no-unused-vars': 'error',
    'eslint/prefer-const': 'error',
    'import/no-cycle': 'error',
    'import/no-duplicates': 'error',
    'typescript/consistent-type-imports': 'error',
    'typescript/no-explicit-any': 'error',
    'typescript/no-non-null-assertion': 'error',
    'typescript/consistent-type-assertions': [
      'error',
      {
        assertionStyle: 'never',
      },
    ],
    'typescript/ban-ts-comment': [
      'error',
      {
        'ts-expect-error': true,
        'ts-ignore': true,
        'ts-nocheck': true,
      },
    ],
    'typescript/no-extraneous-class': [
      'error',
      {
        allowWithDecorator: true,
      },
    ],
    'unicorn/no-static-only-class': 'error',
  },
  overrides: [
    {
      files: ['apps/api/**/*.{ts,tsx}', 'packages/api/**/*.ts'],
      rules: {
        'import/no-cycle': [
          'error',
          {
            ignoreTypes: false,
          },
        ],
      },
    },
    {
      files: ['apps/api/**/*.{ts,tsx}'],
      rules: {
        'typescript/consistent-type-imports': 'off',
        'typescript/parameter-properties': [
          'error',
          {
            prefer: 'class-property',
          },
        ],
      },
    },
    {
      files: ['apps/api/src/modules/notification/email-messages/infrastructure/templates/**/*.tsx'],
      plugins: ['react'],
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}', 'apps/api/test/**/*.ts', 'apps/api/scripts/**/*.ts'],
      rules: {
        'aido/no-member-accessibility': 'error',
        'no-restricted-imports': restrictedImports('forwardRef'),
      },
    },
    {
      files: ['apps/api/src/modules/**/*.{ts,tsx}'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports('forwardRef', 'nestRequest', 'nestException'),
      },
    },
    {
      files: ['apps/api/src/modules/**/*.{ts,tsx}', 'apps/api/src/shared/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'eslint/no-restricted-globals': RESTRICTED_SERVER_GLOBALS,
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'eslint/no-console': 'error',
      },
    },
    {
      files: ['apps/api/src/modules/*/*/infrastructure/persistence/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(
          'forwardRef',
          'nestRequest',
          'nestException',
          'repositoryLogger',
        ),
      },
    },
    {
      files: ['apps/api/src/shared/domain/**/*.ts'],
      rules: {
        'aido/no-member-accessibility': ['error', { allowProtected: true }],
      },
    },
    {
      // 켜면 늘 거짓인 비교 같은 oxc의 correctness 규칙도 함께 돈다
      files: ['apps/api/**/*.{ts,tsx}', 'packages/api/**/*.ts'],
      plugins: ['oxc'],
      rules: {
        'eslint/preserve-caught-error': 'error',
        'oxc/no-accumulating-spread': 'error',
        'import/first': 'error',
        'unicorn/no-useless-promise-resolve-reject': 'error',
      },
    },
    {
      files: ['apps/api/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
      rules: {
        'aido/range-comparison-order': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
      excludeFiles: ['**/*.d.ts'],
      rules: {
        'aido/no-strict-nullish': 'error',
      },
    },
    {
      files: ['apps/api/test/**/*.ts'],
      // 출시된 앱이 읽던 모양을 그대로 고정하는 검사라 옛 z.cuid()를 남긴다
      excludeFiles: ['apps/api/test/e2e/platform/released-client-compatibility.e2e-spec.ts'],
      rules: {
        'no-restricted-properties': restrictedProperties('zodCuid'),
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'],
      rules: {
        'no-restricted-properties': restrictedProperties(
          'zodNativeEnum',
          'zodCuid',
          'zodPassthrough',
          'zodStrict',
          'zodMerge',
          'zodSuperRefine',
          'zodErrorMap',
        ),
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'aido/time-constant-unit': 'error',
        'aido/no-locale-literal-comparison': 'error',
      },
    },
    {
      // 함수 모양(docs/conventions/functions.md). 테스트는 화살표 콜백만 맞춘다
      files: ['apps/api/src/**/*.{ts,tsx}', 'apps/api/scripts/**/*.ts', 'packages/api/src/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'aido/function-declaration': 'error',
        'aido/no-object-method-shorthand': 'error',
        'aido/no-class-arrow-field': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'aido/drizzle-write-requires-where': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: [...SERVER_TEST_FILES, ...RAW_SQL_FILES],
      rules: {
        'aido/raw-sql-location': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}', 'packages/api/src/contracts/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'aido/no-vocabulary-copy': 'error',
      },
    },
    {
      files: [
        'apps/api/src/modules/*/*/{domain,application}/**/*.ts',
        'apps/api/src/modules/*/shared/**/*.ts',
        'apps/api/src/shared/**/*.ts',
      ],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'aido/no-clock-read': ['error', { allowElapsed: true }],
      },
    },
    {
      files: ['apps/api/src/modules/**/*.controller.ts'],
      rules: {
        'aido/controller-contract': 'error',
      },
    },
    {
      files: ['apps/api/src/platform/database/schema/*.ts'],
      rules: {
        'aido/no-pg-enum-literal': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.log-events.ts'],
      rules: {
        'aido/log-event-key': [
          'error',
          {
            constantPattern: 'LogEvent$',
            minSegments: 3,
            maxSegments: 5,
            singleWordOutcome: true,
            contextFromPath: true,
          },
        ],
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: ['apps/api/src/**/*.spec.ts'],
      rules: {
        'aido/logger-event-constant': [
          'error',
          {
            eventProperty: 'event',
            methods: ['log', 'debug', 'warn', 'error', 'verbose', 'fatal'],
          },
        ],
      },
    },
    {
      files: [
        'apps/api/src/**/*.{ts,tsx}',
        'apps/api/test/**/*.ts',
        'apps/api/scripts/**/*.ts',
        'packages/api/src/**/*.ts',
        'packages/api/test/**/*.ts',
      ],
      rules: {
        'aido/no-abbreviation': 'error',
        'aido/no-restating-comment': 'error',
      },
    },
    {
      files: [
        'apps/api/**/*.spec.ts',
        'apps/api/**/*.integration-spec.ts',
        'apps/api/**/*.e2e-spec.ts',
        'apps/api/**/*.performance-spec.ts',
        'apps/api/test/contracts/**/*.contract.ts',
        'packages/api/test/**/*.ts',
      ],
      plugins: ['vitest'],
      rules: {
        ...VITEST_RULES,
        'aido/test-gwt-comments': 'error',
        'aido/no-vitest-module-mock': 'error',
      },
    },
    {
      files: [
        'apps/api/src/**/*.use-case.spec.ts',
        'apps/api/test/fixtures/**/*.ts',
        'apps/api/test/doubles/**/*.ts',
      ],
      plugins: ['vitest'],
      rules: {
        'aido/no-vitest-module-mock': 'error',
        'vitest/no-restricted-vi-methods': [
          'error',
          {
            fn: '포트에 맞는 Stub이나 InMemory 구현을 주입합니다.',
            spyOn: 'Recording 구현에 남은 상태를 확인합니다.',
            useFakeTimers: 'FixedClock으로 시각을 고정합니다.',
            setSystemTime: 'FixedClock에 시각을 전달합니다.',
          },
        ],
      },
    },
    {
      // 예외는 규칙보다 먼저 있던 파일이다. 그 파일을 고칠 때 suppressLogger나 RecordingNestLogger로 옮기고 줄을 지운다
      files: ['apps/api/src/**/*.spec.ts', 'apps/api/test/**/*.ts'],
      excludeFiles: [
        'apps/api/src/modules/ai-assistance/ai-generations/infrastructure/adapters/ai-sdk-generator.adapter.spec.ts',
        'apps/api/src/modules/ai-assistance/ai-generations/infrastructure/adapters/google-provider.adapter.spec.ts',
        'apps/api/src/modules/billing/subscriptions/infrastructure/adapters/revenuecat/revenuecat-store-webhook.adapter.spec.ts',
        'apps/api/src/modules/billing/subscriptions/infrastructure/jobs/store-subscription-reconcile.processor.spec.ts',
        'apps/api/src/modules/notification/email-messages/infrastructure/adapters/log-email-sender.adapter.spec.ts',
        'apps/api/src/modules/notification/email-messages/infrastructure/adapters/nest-mail-email-sender.adapter.spec.ts',
        'apps/api/src/modules/notification/notifications/infrastructure/jobs/notification-queue.processor.spec.ts',
        'apps/api/src/modules/notification/push-dispatches/infrastructure/adapters/expo-push-channel.adapter.spec.ts',
        'apps/api/src/modules/notification/reminders/infrastructure/jobs/todo-reminder-queue.processor.spec.ts',
        'apps/api/src/modules/operations/admin-notices/infrastructure/adapters/discord-admin-notifier.adapter.spec.ts',
        'apps/api/src/modules/operations/admin-notices/infrastructure/adapters/log-admin-notifier.adapter.spec.ts',
        'apps/api/src/modules/operations/admin-notices/infrastructure/jobs/daily-signup-summary.scheduler.spec.ts',
        'apps/api/src/modules/weather/weather-reports/infrastructure/adapters/kasi-sun-time.adapter.spec.ts',
        'apps/api/src/modules/weather/weather-reports/infrastructure/adapters/kma-weather-forecast.adapter.spec.ts',
        'apps/api/src/modules/weather/weather-reports/infrastructure/adapters/weatherkit-attribution.adapter.spec.ts',
        'apps/api/src/modules/weather/weather-reports/infrastructure/adapters/weatherkit-report.adapter.spec.ts',
        'apps/api/src/modules/weather/weather-reports/infrastructure/adapters/weatherkit-token.adapter.spec.ts',
        'apps/api/src/platform/database/cls-unit-of-work.spec.ts',
        'apps/api/src/platform/health/indicators/outbound.health.spec.ts',
        'apps/api/src/platform/http/interceptors/response-contract.interceptor.spec.ts',
        'apps/api/src/platform/observability/alerting.module.spec.ts',
        'apps/api/src/platform/observability/sentry-exception-reporter.adapter.spec.ts',
        'apps/api/src/platform/observability/sentry-operational-alert.adapter.spec.ts',
        'apps/api/src/platform/resilience/outbound-policy.spec.ts',
        'apps/api/test/e2e/billing/subscriptions-webhook-store.e2e-spec.ts',
        'apps/api/test/integration/ai-assistance/ai-generations/ai-spend-budget.integration-spec.ts',
        'apps/api/test/integration/notification/reminders/reminder-sweep-catch-up.integration-spec.ts',
        'apps/api/test/integration/notification/reminders/todo-reminder-throughput.integration-spec.ts',
        'apps/api/test/integration/planning/todo-series/todo-series-dormancy.integration-spec.ts',
        'apps/api/test/integration/platform/database/postgres-pool-timeout.integration-spec.ts',
        'apps/api/test/integration/platform/events/domain-event-fan-out.integration-spec.ts',
      ],
      rules: {
        'aido/no-logger-prototype': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: ['**/*.errors.ts', ...SERVER_TEST_FILES],
      rules: {
        'aido/no-inline-coded-exception': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'aido/aggregate-shape': 'error',
        'aido/member-order': 'error',
        'aido/max-params': ['error', { max: 3 }],
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: [
        ...SERVER_TEST_FILES,
        '**/*.messages.ts',
        'apps/api/src/platform/database/schema/**',
      ],
      rules: {
        'max-lines': ['error', { max: 400 }],
        'max-lines-per-function': ['error', { max: 80 }],
      },
    },
    {
      files: ['apps/api/src/**/*.port.ts'],
      rules: {
        'aido/port-id-value-object': 'error',
        'aido/port-return-shape': 'error',
      },
    },
    {
      files: ['apps/api/src/shared/application/ports/domain-event-publisher.port.ts'],
      rules: {
        'aido/port-id-value-object': ['error', { technicalIds: ['eventId'] }],
      },
    },
    {
      files: ['apps/api/src/**/*.mapper.ts', 'apps/api/src/**/*.log-events.ts'],
      rules: {
        'aido/pure-role-files': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.use-case.ts'],
      rules: {
        'aido/use-case-single-execute': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: [
        '**/*.errors.ts',
        'apps/api/src/shared/**/*.exception.ts',
        ...SERVER_TEST_FILES,
      ],
      rules: {
        'aido/error-class-location': 'error',
      },
    },
    {
      files: ['apps/api/src/**/application/**/*.ts', 'apps/api/src/**/domain/**/*.ts'],
      excludeFiles: [
        '**/*.errors.ts',
        'apps/api/src/shared/**/*.exception.ts',
        ...SERVER_TEST_FILES,
      ],
      rules: {
        'aido/error-class-location': ['error', { inlineThrow: true }],
      },
    },
    {
      files: ['apps/api/src/**/application/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'aido/read-model-suffix': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.read-model.ts'],
      rules: {
        'aido/read-model-suffix': ['error', { exportSuffix: 'ReadModel' }],
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: [
        'apps/api/src/modules/*/*/presentation/http/*.rate-limits.ts',
        ...SERVER_TEST_FILES,
      ],
      rules: {
        'aido/rate-limit-location': 'error',
      },
    },
    {
      files: ['apps/api/src/modules/*/*/presentation/http/*.rate-limits.ts'],
      rules: {
        'aido/rate-limit-location': ['error', { definitionFile: true }],
      },
    },
    {
      files: ['apps/api/src/modules/**/*.ts'],
      rules: {
        'aido/no-foreign-context-table': 'error',
      },
    },
    {
      files: ['apps/api/src/**/index.ts'],
      excludeFiles: ['apps/api/src/platform/database/schema/index.ts'],
      rules: {
        'aido/no-barrel-file': 'error',
      },
    },
    {
      files: ['apps/api/test/**/index.ts'],
      rules: {
        'aido/no-barrel-file': 'error',
      },
    },
    {
      files: [
        'apps/api/test/fixtures/**/*.ts',
        'apps/api/test/doubles/**/*.ts',
        'apps/api/test/e2e/helpers/**/*.ts',
      ],
      rules: {
        'aido/no-re-export': 'error',
      },
    },
    {
      files: [
        '**/*.spec.ts',
        '**/*.test.ts',
        '**/*.e2e-spec.ts',
        '**/*.integration-spec.ts',
        'apps/api/test/**/*.ts',
      ],
      rules: {
        'typescript/no-explicit-any': 'off',
        'typescript/ban-ts-comment': [
          'error',
          {
            'ts-expect-error': 'allow-with-description',
            'ts-ignore': true,
            'ts-nocheck': true,
          },
        ],
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: [
        'apps/api/src/platform/config/env.ts',
        'apps/api/src/**/*.config.ts',
        '**/*.spec.ts',
      ],
      rules: {
        'node/no-process-env': 'error',
      },
    },
    {
      files: ['apps/api/**/*.{ts,tsx}', 'packages/api/**/*.ts'],
      rules: {
        'unicorn/filename-case': [
          'error',
          {
            case: 'kebabCase',
            multipleFileExtensions: false,
          },
        ],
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
      },
    },
    {
      files: ['packages/api/src/**/*.ts'],
      rules: {
        'no-restricted-imports': restrictedImports('contractRuntime'),
      },
    },
    {
      files: ['packages/api/src/contracts/*/v1/**/*.ts'],
      rules: {
        'no-restricted-imports': restrictedImports('contractRuntime', 'newerContract'),
      },
    },
    {
      files: ['packages/api/src/vocabulary/**/*.ts'],
      rules: {
        'no-restricted-imports': restrictedImports('vocabularyRuntime'),
      },
    },
    {
      files: ['apps/api/src/shared/domain/**/*.ts', 'apps/api/src/shared/application/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports('sharedLayers', 'vendorSdk'),
        'typescript/consistent-type-imports': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.providers.ts'],
      rules: {
        'eslint/object-shorthand': 'error',
      },
    },
    {
      files: ['apps/api/src/modules/*/*/domain/**/*.ts', 'apps/api/src/modules/*/shared/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(
          'domainFramework',
          'domainOuterLayers',
          'vendorSdk',
          'contractTypes',
        ),
        'typescript/consistent-type-imports': 'error',
      },
    },
    {
      files: ['apps/api/src/modules/*/*/application/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(
          'applicationFramework',
          'applicationOuterLayers',
          'vendorSdk',
          'contractTypes',
        ),
        'typescript/consistent-type-imports': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}', 'packages/api/src/**/*.ts'],
      excludeFiles: SERVER_TEST_FILES,
      rules: {
        ...MODERN_SYNTAX,
        'aido/no-switch-statement': 'error',
      },
    },
    {
      files: ['apps/api/src/**/*.{ts,tsx}'],
      excludeFiles: [
        'apps/api/src/**/*.public.ts',
        'apps/api/src/platform/database/schema/index.ts',
        'apps/api/src/platform/database/schema/tables.schema.ts',
      ],
      plugins: ['oxc'],
      rules: {
        'oxc/no-barrel-file': [
          'error',
          {
            threshold: 0,
          },
        ],
        'aido/no-re-export': 'error',
      },
    },
    {
      // apps/mobile/oxlint.config.mts가 extends로 이 override를 받으면 globs는 apps/mobile 기준이라 앱 도구는 store-metadata·plugins·.maestro로 적는다
      files: [
        'scripts/**/*.{js,mjs,cjs,ts}',
        'tooling/**/*.{js,mjs,cjs,mts,ts}',
        'turbo/generators/**/*.{mjs,ts}',
        'apps/api/scripts/**/*.{cjs,mjs,ts}',
        'store-metadata/**/*.mjs',
        'plugins/**/*.{js,mjs}',
        '.maestro/**/scripts/*.{js,ts}',
      ],
      rules: {
        ...MODERN_SYNTAX,
        'aido/no-abbreviation': 'error',
      },
    },
  ],
});
