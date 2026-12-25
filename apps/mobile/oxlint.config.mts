import { defineConfig } from 'oxlint';

import rootConfig from '../../oxlint.config.mts';
import {
  JEST_FILES,
  TEST_FILES,
  TEST_SOURCES,
} from '../../tooling/oxlint-plugin-aido/config/globs.mjs';
import { MODERN_SYNTAX } from '../../tooling/oxlint-plugin-aido/config/modern-syntax.mjs';
import {
  restrictedImports,
  restrictedProperties,
} from '../../tooling/oxlint-plugin-aido/config/restrictions.mjs';

// shared/ui는 heroui-native와 react-native의 부품을 감싸는 곳이라 heroui 금지 목록 둘과 reactNativePrimitives가 빠진다
const UI_IMPORTS = ['reactNativeWrapped', 'formContext', 'diContext', 'formField'];
const APP_IMPORTS = ['herouiWrapped', 'herouiReplaced', 'reactNativePrimitives', ...UI_IMPORTS];

// routerSetParams는 params 훅만 풀려 있어 층마다 따로 더한다
const APP_PROPERTIES = [
  'toSorted',
  'arrayFromAsync',
  'promiseWithResolvers',
  'platformOs',
  'alert',
  'objectAssign',
  'zodNativeEnum',
  'zodPassthrough',
  'zodSuperRefine',
  'zodStrip',
];

// 위치·틀만 말하는 이름. 옵션이 기본 목록을 대신하므로 기본 10개(Body~Wrappers)도 함께 적는다
const POSITION_SUFFIXES = [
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
];

export default defineConfig({
  extends: [rootConfig],
  plugins: ['import', 'typescript', 'unicorn', 'node', 'react', 'jest', 'promise', 'oxc'],
  categories: {
    correctness: 'error',
  },
  ignorePatterns: [
    'assets/**',
    '.agents/**',
    '.claude/skills/**',
    'dist/**',
    'coverage/**',
    'uniwind-types.d.ts',
  ],
  rules: {
    'eslint/no-void': 'error',
    'react/rules-of-hooks': 'error',
    'react/exhaustive-deps': 'error',
    // 루트 AGENTS 공통 규칙(`#` 비공개만, 생성자 파라미터 프로퍼티 금지)을 앱에도 건다. 중첩 삼항 금지는 루트가 건다
    'aido/no-member-accessibility': 'error',
    'typescript/parameter-properties': ['error', { prefer: 'class-property' }],
    'eslint/preserve-caught-error': 'error',
    'import/first': 'error',
    'oxc/no-accumulating-spread': 'error',
    'unicorn/no-useless-promise-resolve-reject': 'error',
    // ReportList가 <ReportList.Empty … />를 그리는 부속 구조를 재귀로 잘못 본다
    'oxc/only-used-in-recursion': 'off',
  },
  overrides: [
    {
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}', 'jest.setup.ts'],
      rules: {
        ...MODERN_SYNTAX,
        // toSorted로 고치라고 하는데 앱의 Hermes에 없다. 도구 스크립트는 Node라 루트 묶음이 건다
        'unicorn/no-array-sort': 'off',
        'aido/no-abbreviation': 'error',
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
        'no-restricted-properties': restrictedProperties('toSorted', 'arrayFromAsync'),
        'aido/no-strict-nullish': 'error',
        'aido/range-comparison-order': 'error',
        'aido/predicate-name': 'error',
        'aido/prop-name': 'error',
        // 테스트에서도 메서드를 값으로 넘기면 this가 끊긴다
        'aido/no-unbound-policy-method': 'error',
      },
    },
    {
      files: ['src/**', 'app/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(...APP_IMPORTS),
        'no-restricted-properties': restrictedProperties(...APP_PROPERTIES, 'routerSetParams'),
        'aido/function-declaration': 'error',
        'aido/policy-facade': 'error',
        'aido/function-name': 'error',
        'aido/type-name': 'error',
        'aido/worklet-param-default': 'error',
        'aido/no-render-call': 'error',
        'aido/form-shape': 'error',
        'aido/no-business-comparison': 'error',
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
        'aido/effect-cleanup': 'error',
        'aido/error-boundary-fallback': 'error',
        'aido/forward-on-press': 'error',
        'aido/namespace-part-name': 'error',
        'aido/no-inline-query-options': 'error',
        'aido/no-route-id-props': 'error',
        'aido/policy-model-parameter': 'error',
        'aido/props-interface': 'error',
        'aido/query-client-location': 'error',
        'aido/storage-key-location': 'error',
        'aido/storage-key-shape': [
          'error',
          {
            // 판 없이 나간 키. 이름을 바꾸면 사람이 고른 설정과 기기 id가 사라진다
            frozenKeys: [
              'aido_calendar_view_mode',
              'aido_font_scale',
              'aido_language',
              'aido_theme_mode',
              'aido_installation_id',
              'aido_device_id',
              'aido_draft_encryption_key',
            ],
          },
        ],
        'aido/route-param-name': 'error',
        'aido/http-status-literal': 'error',
        'aido/app-state-location': 'error',
        'aido/back-handler-location': 'error',
        'aido/no-classname-concat': 'error',
        'aido/shared-value-accessor': 'error',
        'aido/no-switch-statement': 'error',
        'aido/no-locale-literal-comparison': 'error',
        'aido/no-restating-comment': 'error',
        // 문구는 t()로만 그린다. 허용한 것은 값 사이의 기호다
        'react/jsx-no-literals': [
          'error',
          { allowedStrings: ['·', '•', '/', '✓', '@', '.', '(', ')', '-'] },
        ],
      },
    },
    {
      // route 파일(app/)은 default export로 내보내야 한다. Jest가 갈아 끼우는 mock도 원본처럼 default다
      files: ['src/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'import/no-default-export': 'error',
      },
    },
    {
      // route 파일은 [todoId].tsx처럼 params 이름을 따른다
      files: ['src/**'],
      rules: {
        'unicorn/filename-case': ['error', { case: 'kebabCase', multipleFileExtensions: false }],
      },
    },
    {
      files: ['src/**/domains/**', 'src/**/*.model.ts', 'src/**/*.mapper.ts'],
      excludeFiles: TEST_FILES,
      rules: {
        'eslint/no-param-reassign': ['error', { props: true }],
      },
    },
    {
      files: ['app/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(...APP_IMPORTS, 'storedValueIn'),
        'aido/route-params-guard': 'error',
      },
    },
    {
      files: ['src/features/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(
          ...APP_IMPORTS,
          'storedValueIn',
          'analytics',
          'apiError',
          'codedError',
        ),
        'no-restricted-properties': restrictedProperties(
          ...APP_PROPERTIES,
          'routerSetParams',
          'hasCode',
          'keyboardListener',
        ),
      },
    },
    {
      files: ['src/features/**/*.error.ts'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(...APP_IMPORTS, 'storedValueIn', 'analytics'),
        'no-restricted-properties': restrictedProperties(...APP_PROPERTIES, 'routerSetParams'),
      },
    },
    {
      files: ['src/**/*.model.ts'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-properties': restrictedProperties(
          ...APP_PROPERTIES,
          'routerSetParams',
          'hasCode',
          'keyboardListener',
          'modelOptional',
          'modelNullish',
        ),
      },
    },
    {
      files: ['src/shared/ui/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports(...UI_IMPORTS),
      },
    },
    {
      files: JEST_FILES,
      rules: {
        'no-restricted-imports': restrictedImports('herouiWrapped', 'testQueryClient'),
        'aido/no-jest-module-mock': 'error',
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
      files: ['src/shared/ui/**/*.{spec,test}.{ts,tsx}'],
      rules: {
        'no-restricted-imports': restrictedImports('testQueryClient'),
      },
    },
    {
      files: ['src/testing/query-client.ts'],
      rules: {
        'no-restricted-imports': restrictedImports('herouiWrapped'),
      },
    },
    {
      files: ['src/shared/hooks/use-view.ts'],
      rules: {
        'no-restricted-properties': restrictedProperties(...APP_PROPERTIES),
      },
    },
    {
      files: ['**/hooks/use-*-params.{ts,tsx}'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-properties': restrictedProperties(...APP_PROPERTIES, 'zodObject'),
      },
    },
    {
      files: ['src/features/**/hooks/use-*-params.{ts,tsx}'],
      excludeFiles: TEST_FILES,
      rules: {
        'no-restricted-properties': restrictedProperties(
          ...APP_PROPERTIES,
          'hasCode',
          'keyboardListener',
          'zodObject',
        ),
      },
    },
    {
      files: ['src/**/*.d.ts'],
      rules: {
        'aido/no-strict-nullish': 'off',
        'aido/function-declaration': 'off',
      },
    },
    {
      // app/_layout.tsx의 오류 화면은 Provider 밖이라 RN Text를 쓴다
      files: ['src/**/*.tsx', 'app/**/*.tsx'],
      excludeFiles: ['app/_layout.tsx'],
      rules: {
        'aido/text-style-by-props': 'error',
      },
    },
    {
      // 옛 토큰 이름을 다 지운 폴더. 화면 PR이 마지막 커밋에서 자기 폴더를 더하고 D16이 앱 전체로 넓힌다
      files: [
        'src/shared/ui/{box,flex,grid,h-stack,v-stack,spacing}/**',
        'src/shared/ui/{readable-content,word-wrap-text}/**',
        'src/shared/ui/{button,text-button,icon-button,icon-count-button}/**',
        'src/shared/ui/{inline-alert,menu-action-item}/**',
        'src/shared/ui/{input,text-area,search-field,checkbox,choice-option,list-row,settings-list-group,tab-trigger,meter}/**',
        'src/shared/ui/{bottom-sheet,confirm-bottom-sheet,route-bottom-sheet,toast}/**',
        'src/shared/ui/{mascot,result,query-error-boundary,text-highlighter}/**',
        'src/shared/ui/{height-reveal,scalloped-shape,thread-line}/**',
        'src/features/planning/todo/{hooks,utils}/**',
        'src/features/planning/todo/components/{calendar,todo-day-summary}/**',
        // 고르는 시트와 친구 목록·검색은 그 화면 PR이 더한다
        'src/features/planning/todo/components/{todo-list,todo-group,todo-row,todo-row-highlight,todo-stamp,todo-fold-row,todo-carry-over-card}.tsx',
        'src/features/planning/todo/components/{my-todo-row,sub-todos,sub-todo-row,finished-todos}.tsx',
        'app/(app)/(tabs)/(todos)/_layout.tsx',
        'app/(app)/(tabs)/(todos)/feed/**',
        'src/features/planning/composer/**',
        'src/features/planning/todo/components/{date-picker-calendar,picker-chips,picker-date-cell,picker-month-bar,picker-title-bar}.tsx',
        'src/features/planning/todo/components/{todo-date-picker,todo-date-bottom-sheet,todo-time-picker,todo-time-bottom-sheet,todo-reminder-picker,todo-priority-picker,todo-repeat-picker,todo-repeat-preview}.tsx',
        'src/features/planning/todo/components/{todo-composer-bar,todo-composer-bottom-sheet,todo-composer-submit-button,todo-schedule-chips,todo-more-options,todo-title-input,todo-facts,todo-scope-select,todo-scope-step}.tsx',
        'src/features/planning/todo/components/{todo,sub-todo}-actions-bottom-sheet.tsx',
        'src/features/planning/todo/components/todo-category-bottom-sheet.tsx',
        'src/features/engagement/comment/**',
        'src/features/planning/category/**',
        'src/features/voice/components/{voice-note-*,plan-review,sentence-caption-list,tangled-yarn,yarn-stroke}.tsx',
        'src/features/voice/components/{voice-note-recorder,voice-note-result}/**',
        'app/(app)/voice-notes/**',
        'app/(app)/(tabs)/(me,todos)/settings/voice-storage.tsx',
        'src/features/social/{friend,invite,moderation,nudge}/**',
        'app/invite/**',
        'app/**/{friends,invite-welcome,nudges,users}/**',
        'src/features/planning/todo/components/{todo-recent-searches,todo-search-list}.tsx',
        'src/features/weather/**',
        'src/features/notification/components/{mark-all-as-read-button,notification-list,notification-list-row,sent-nudge-list}.tsx',
        'app/(app)/weather/**',
        'app/(app)/(tabs)/(me,todos)/notifications/**',
        'app/(app)/(tabs)/(todos)/search/**',
        'src/features/identity/user/**',
        'src/features/device/app-icon/**',
        'src/features/app-config/app-version/**',
        'src/features/app-config/whats-new/components/{release-row,whats-new-menu-row}.tsx',
        'src/features/identity/auth/components/account-action-buttons.tsx',
        'src/features/notification/components/{push-delivery-settings,push-permission-settings,reminder-time-input,time-format-setting,weather-notification-settings}.tsx',
        'src/features/billing/subscription/components/{access-tier-chip,plan-summary,remaining-quota}.tsx',
        'src/bootstrap/navigation/{my-page-menu-pane,my-page-record-tiles,my-page-stack,notification-settings}.tsx',
        'app/+not-found.tsx',
        'app/(app)/(tabs)/(me,todos)/whats-new/releases.tsx',
        'app/(app)/(tabs)/(me,todos)/settings/{app-icon,change-password,delete-account,edit-name,font-size,inquiry,language,linked-accounts,profile,profile-image,terms,theme}.tsx',
        'app/(app)/(tabs)/(me,todos)/settings/notifications/**',
        'src/features/insights/**',
        'src/features/assistant/**',
        'app/(app)/suggestions/**',
        'app/(app)/cat-badges/**',
        'app/(app)/(tabs)/(me,todos)/{achievements,reports}/**',
        'src/features/billing/subscription/**',
        'src/bootstrap/navigation/subscription-checkout.tsx',
        'src/features/identity/auth/**',
        'app/(auth)/**',
        'src/features/planning/todo-import/**',
        'app/(app)/(tabs)/(me,todos)/todo-import/**',
      ],
      rules: {
        'aido/no-legacy-token': 'error',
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
        'aido/one-spacing-notation': 'error',
      },
    },
    {
      files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
      excludeFiles: [
        // 테마 밖의 색(docs/design.md#색을-직접-쓰는-예외)
        'src/features/weather/constants/{weather-colors,weather-scene-palette}.constants.ts',
        'src/features/weather/components/weather-scene-canvas/**',
        'src/features/weather/components/{weather-icon,weather-scroll-view}.tsx',
        'src/features/weather/components/weather-sun-moon/weather-moon-icon.tsx',
        'src/features/weather/hooks/use-weather-surface.ts',
        'src/features/weather/utils/temperature-color.view-model.ts',
        'src/features/device/widget/constants/widget.constants.ts',
        'src/features/device/widget/components/widgets.ios.tsx',
        'src/features/voice/constants/voice.constants.ts',
        'src/features/planning/category/constants/todo-category.constants.ts',
        'src/shared/utils/ink-color.ts',
        'src/features/identity/auth/constants/login-hero.constants.ts',
        'src/shared/infra/notification/expo-push-notification-gateway.ts',
        ...TEST_FILES,
      ],
      rules: {
        'aido/no-raw-color': 'error',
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
      files: ['src/**/components/**', 'app/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'aido/no-business-comparison': ['error', { modelFields: true }],
      },
    },
    {
      files: ['src/**/domains/**'],
      rules: {
        'aido/no-business-comparison': 'off',
      },
    },
    {
      files: ['src/features/**', 'app/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'aido/component-name': [
          'error',
          {
            suffixes: POSITION_SUFFIXES,
            standaloneNames: ['Header', 'Footer'],
            // *BottomSheet·*Row로 바꿀 이름. 그 화면을 고치는 PR이 자기 줄을 지우고 D16에서 빈 목록이 된다
            allowNames: [
              'TodoCommentItem', // D05
              'ImportDateSheet', // D15
              'CategoryTargetSheet', // D15
            ],
          },
        ],
      },
    },
    {
      files: ['src/shared/**/*.{ts,tsx}'],
      excludeFiles: TEST_SOURCES,
      rules: {
        // allowNames는 shared/ui 카탈로그가 정한 이름(heroui와 같은 TextArea, 칸 영역 PaneArea)이다
        'aido/component-name': [
          'error',
          {
            suffixes: POSITION_SUFFIXES,
            standaloneNames: ['Header', 'Footer'],
            allowNames: [
              'ReadableContent',
              'MenuContent',
              'HintPopoverContent',
              'TextArea',
              'BottomSheetTextArea',
              'PaneArea',
              'MeasuredPaneArea',
              // *Row로 바꾸거나 지울 이름. MenuActionItem은 D05·D09가 쓰는 곳을 옮기고, 셋 다 D16까지 지운다
              'MenuActionItem',
              'GridItem',
              'OverlayItem',
            ],
          },
        ],
      },
    },
    {
      files: ['src/**/domains/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'aido/no-this-outside-class': 'error',
      },
    },
    {
      files: ['src/**', 'app/**'],
      excludeFiles: ['src/**/domains/**', 'src/shared/draft/draft.model.ts'],
      rules: {
        'aido/policy-location': 'error',
      },
    },
    {
      files: ['src/**/*.model.ts'],
      excludeFiles: TEST_FILES,
      rules: {
        'aido/model-exports': 'error',
        'aido/model-function-exports': 'error',
      },
    },
    {
      files: ['src/**/domains/**', 'src/**/*.model.ts'],
      excludeFiles: TEST_FILES,
      rules: {
        // 새 스타일의 그림 말(실타래 달력·말풍선·고양이 자세)도 화면 말이다
        'aido/model-no-presentation': ['error', { words: ['yarn', 'bubble', 'pose'] }],
      },
    },
    {
      files: ['src/**/queries/*.mutations.ts'],
      excludeFiles: TEST_FILES,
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
      excludeFiles: TEST_FILES,
      rules: {
        'aido/mutation-error-feedback': 'error',
      },
    },
    {
      // 서버 오류의 상태·details·5xx 코드는 *.error.ts의 이름 있는 판별 함수로만 읽는다
      files: ['src/features/**', 'app/**'],
      excludeFiles: ['src/features/**/*.error.ts', ...TEST_SOURCES],
      rules: {
        'aido/no-error-field-access': 'error',
      },
    },
    {
      files: ['src/features/**/*-card.tsx', 'src/shared/ui/**/*-card.tsx'],
      excludeFiles: TEST_FILES,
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
        ...TEST_FILES,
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
      excludeFiles: ['**/hooks/use-*-params.{ts,tsx}', ...TEST_FILES],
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
      files: ['src/features/**/components/**'],
      excludeFiles: TEST_FILES,
      rules: {
        'aido/form-owner': 'error',
        'aido/component-outer-spacing': 'error',
      },
    },
    {
      files: ['app/**', 'src/features/**/components/**', 'src/**/hooks/**'],
      excludeFiles: TEST_FILES,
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
        'src/features/social/nudge/components/nudge-thanks-bottom-sheet.tsx',
        'src/features/social/nudge/components/todo-thanks-summary.tsx',
      ],
      rules: {
        'aido/error-boundary-fallback': 'off',
      },
    },
    {
      // 래칫. 실은 부모 줄과 딸린 줄이 한 조각씩 그려 홀로 그리는 본체가 없다
      files: ['src/shared/ui/steps/**', 'src/shared/ui/thread-line/**'],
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
      files: ['src/shared/domains/completion-rate.model.ts'],
      rules: {
        'aido/model-exports': 'off',
      },
    },
    // 규칙이 처음 나오는 블록이 켜는 자리이고 뒤따르는 같은 규칙의 off 블록은 허용 경로다.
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
      excludeFiles: TEST_SOURCES,
      rules: {
        'aido/track-location': 'error',
      },
    },
    {
      files: ['src/**', 'app/**'],
      excludeFiles: [
        'src/shared/date/clock.ts',
        // 지금이 아니라 녹음이 흐른 시간을 잰다. 새 말하기 화면(D07·D08)이 다시 쓰며 세 줄을 지운다
        'src/features/voice/hooks/use-voice-capture-session.ts',
        'src/features/voice/hooks/use-voice-capture-telemetry.ts',
        'src/features/voice/services/voice-recognizer.session.ts',
        ...TEST_FILES,
      ],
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
      excludeFiles: TEST_SOURCES,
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
      files: ['src/testing/timers.ts'],
      rules: {
        'jest/no-restricted-jest-methods': 'off',
      },
    },
  ],
});
