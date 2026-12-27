const IMPORT_BANS = {
  forwardRef: {
    name: '@nestjs/common',
    importNames: ['forwardRef'],
    message: 'forwardRef 순환 의존. 좁은 Port를 public으로 열고 반대 방향은 이벤트로 바꾼다.',
  },
  nestRequest: {
    regex: '^@nestjs/common$',
    importNamePattern: '^(?:Headers|Req|Request|Res|Response|Next|Session)$',
    message:
      '요청은 @CurrentRequestClient()·@AppVersion()·@CurrentUser()로 읽습니다. @Res()는 응답 계약 검사를 건너뜁니다.',
  },
  nestException: {
    regex: '^@nestjs/common$',
    importNamePattern: 'Exception$',
    message:
      'Nest 예외에는 ErrorCode가 없습니다. <slice>.errors.ts의 이름 있는 생성 함수로 던집니다.',
  },
  repositoryLogger: {
    name: '@nestjs/common',
    importNames: ['Logger'],
    message: '저장소·매퍼는 로그를 남기지 않습니다. 결과를 돌려주고 UseCase가 남깁니다.',
  },
  newerContract: {
    regex: '(?:^|/)v(?:[2-9]|\\d{2,})/',
    message: '출시된 v1 계약은 새 버전을 모릅니다. v2가 v1을 넓혀 씁니다.',
  },
  contractRuntime: {
    regex:
      '^@nestjs/|^drizzle-orm(?:/|$)|^@aido/(?:server|mobile)(?:/|$)|^node:|^pg(?:/|$)|^react-native(?:/|$)',
    message: '공유 REST 계약은 서버·네이티브 runtime에 의존할 수 없습니다.',
  },
  vocabularyRuntime: {
    regex:
      '^@nestjs/|^drizzle-orm(?:/|$)|^@aido/(?:server|mobile)(?:/|$)|^node:|^pg(?:/|$)|^react-native(?:/|$)|^zod(?:/|$)|(?:^|/)(?:contracts|errors)(?:/|$)',
    message: '공유 vocabulary는 runtime·Zod·REST 스키마에 의존할 수 없습니다.',
  },
  sharedLayers: {
    regex: '^@nestjs/|(?:^|/)(?:platform|infrastructure|presentation|modules)(?:/|$)',
    message: 'Shared Domain/Application은 framework·구현·개별 Context에 의존할 수 없습니다.',
  },
  vendorSdk: {
    regex:
      '^(?:pg|pg-boss|drizzle-orm|drizzle-kit|ioredis|jose|ai|google-auth-library|expo-server-sdk)(?:/|$)|^@(?:ai-sdk|sentry)/',
    message: '외부 I/O·vendor SDK는 Infrastructure Adapter가 소유합니다.',
  },
  domainFramework: {
    regex: '^@nestjs/|(?:^|/)platform(?:/|$)',
    message: 'Domain은 framework·ORM·platform 구현에 의존할 수 없습니다.',
  },
  domainOuterLayers: {
    regex: '(?:^|/)(?:application|infrastructure|presentation)(?:/|$)',
    message: 'Domain은 Application·Infrastructure·Presentation에 의존할 수 없습니다.',
  },
  contractTypes: {
    regex: '^@aido/api/(?:contracts|common)(?:/|$)',
    message: 'Domain·Application은 계약 타입을 쓰지 않는다. vocabulary·errors만 허용',
  },
  applicationFramework: {
    regex: '^@nestjs/|(?:^|/)platform(?:/|$)',
    message: 'Application은 framework·ORM·platform 구현에 의존할 수 없습니다.',
  },
  applicationOuterLayers: {
    regex: '(?:^|/)(?:infrastructure|presentation)(?:/|$)',
    message: 'Application은 Infrastructure·Presentation 구현에 의존할 수 없습니다.',
  },
  herouiWrapped: {
    name: 'heroui-native',
    importNames: [
      'Alert',
      'Avatar',
      'BottomSheet',
      'Button',
      'Checkbox',
      'Dialog',
      'Input',
      'LinkButton',
      'ListGroup',
      'ScrollShadow',
      'SearchField',
      'Text',
      'TextArea',
      'TextField',
      'Toast',
      'ToastProvider',
      'useToast',
    ],
    message:
      'heroui-native의 부품 대신 그것을 감싼 @src/shared/ui의 부품을 씁니다(Dialog는 useConfirmBottomSheet, Toast는 useAppToast, Alert는 InlineAlert).',
  },
  herouiReplaced: {
    regex: '^heroui-native$',
    importNames: ['Card', 'Label', 'Switch'],
    message:
      '카드는 heroui-native의 Card 대신 Surface를, 글자는 Label 대신 @src/shared/ui의 Text를, 켜고 끄는 줄은 Switch 대신 SettingsListGroup.Toggle을 씁니다.',
  },
  reactNativeWrapped: {
    name: 'react-native',
    importNames: ['Image', 'ActivityIndicator'],
    message:
      'react-native의 Image 대신 @src/shared/ui의 Image를, ActivityIndicator 대신 heroui-native의 Spinner를 씁니다.',
  },
  // 타입 자리(ComponentRef<typeof View>)는 부품을 그리지 않는다. shared/ui는 이 부품으로 공용 부품을 만들어 뺀다
  reactNativePrimitives: {
    name: 'react-native',
    importNames: [
      'Animated',
      'Button',
      'Dimensions',
      'KeyboardAvoidingView',
      'Modal',
      'Pressable',
      'SafeAreaView',
      'Switch',
      'Text',
      'TouchableHighlight',
      'TouchableOpacity',
      'TouchableWithoutFeedback',
      'View',
    ],
    allowTypeImports: true,
    message:
      'react-native의 날것 부품 대신 @src/shared/ui의 Box·Flex·VStack·HStack·Text와 heroui-native의 PressableFeedback을 씁니다. 움직임은 Reanimated, 창 크기는 useWindowDimensions, 키보드는 react-native-keyboard-controller입니다.',
  },
  formContext: {
    name: 'react-hook-form',
    importNames: ['FormProvider', 'useFormContext'],
    message:
      '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
  },
  diContext: {
    regex: '/di-context$',
    importNames: ['DIContext'],
    message:
      'DIContext는 src/testing의 Skia mock만 값을 비우려고 읽습니다. 앱 코드는 di-context의 use{X} 훅으로 꺼내세요(직접 읽으면 누락 검사를 건너뜁니다).',
  },
  formField: {
    regex: '^@src/shared/ui$|/form-field$',
    importNames: ['FormField'],
    message:
      '폼은 변수 form, useForm 제네릭 없이, Controller로 씁니다. FormProvider, useFormContext, FormField, methods, formMethods를 쓰지 않고 form을 props로 넘기세요.',
  },
  storedValueIn: {
    regex: '(?:^@src/|/)shared/storage/use-stored-value$',
    importNames: ['useStoredValueIn'],
    message:
      'useStoredValueIn은 DI 위 설정 Provider만 저장소를 직접 넘겨 씁니다. 기기 값은 schemas/{name}-storage.schema.ts의 저장 값 정의를 useStoredValue로 구독하세요.',
  },
  analytics: {
    regex: '(?:^@src/|/)(?:shared/di/shared-di-context|bootstrap/providers/di-context)$',
    importNames: ['useAnalytics'],
    message: 'feature는 useAnalytics를 직접 쓰지 않습니다. useTrack을 쓰세요.',
  },
  apiError: {
    regex: '(?:^@src/|/)(?:core/errors/api-error|shared/errors)$',
    importNames: ['isApiError'],
    message:
      '서버 오류는 domains/{feature}.error.ts의 이름 있는 판별 함수로만 읽으세요. isApiError와 hasCode를 이 파일에서 직접 쓰지 않습니다.',
  },
  codedError: {
    regex: '(?:^@src/|/)(?:core/errors/result|shared/errors)$',
    importNames: ['isCodedError'],
    message:
      '코드 판별은 domains/{feature}.error.ts의 이름 있는 판별 함수로만 하세요. 예상한 오류인지는 shared/errors의 classifyError로 봅니다.',
  },
  testQueryClient: {
    name: '@tanstack/react-query',
    importNames: ['QueryClient'],
    allowTypeImports: true,
    message:
      '테스트에서 new QueryClient를 직접 만들지 말고 @src/testing의 createTestQueryClient를 쓰세요. 각 테스트가 만들면 정리 타이머가 남아 Jest 종료를 붙잡습니다.',
  },
};

const PROPERTY_BANS = {
  zodNativeEnum: {
    object: 'z',
    property: 'nativeEnum',
    message: 'Zod 4에서 z.nativeEnum은 옛 문법입니다. z.enum을 씁니다.',
  },
  zodCuid: {
    object: 'z',
    property: 'cuid',
    message: 'z.cuid()는 서버가 발급하는 ID 모양과 다릅니다. @aido/api의 entityIdSchema를 씁니다.',
  },
  zodPassthrough: {
    property: 'passthrough',
    message: 'Zod 4에서 .passthrough()는 옛 문법입니다. z.looseObject를 씁니다.',
  },
  zodStrict: {
    property: 'strict',
    message: 'Zod 4에서 .strict()는 옛 문법입니다. z.strictObject를 씁니다.',
  },
  zodMerge: {
    property: 'merge',
    message: 'Zod 4에서 .merge()는 옛 문법입니다. .extend(other.shape)나 펼친 shape로 합칩니다.',
  },
  zodSuperRefine: {
    property: 'superRefine',
    message: 'Zod 4에서 .superRefine()은 옛 문법입니다. .check()나 .refine()을 씁니다.',
  },
  zodErrorMap: {
    property: 'errorMap',
    message: 'Zod 4에서 errorMap은 옛 문법입니다. error 옵션을 씁니다.',
  },
  toSorted: {
    property: 'toSorted',
    message:
      'toSorted는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. es-toolkit의 sortBy를 쓰세요.',
  },
  arrayFromAsync: {
    object: 'Array',
    property: 'fromAsync',
    message: 'fromAsync는 앱의 Hermes에 없어 호출하면 앱에서만 죽습니다. for await를 쓰세요.',
  },
  promiseWithResolvers: {
    object: 'Promise',
    property: 'withResolvers',
    message:
      '앱의 Hermes에서 확인하지 않은 API라 테스트 도구에서만 씁니다. new Promise로 resolve를 받으세요.',
  },
  platformOs: {
    object: 'Platform',
    property: 'OS',
    message:
      'Platform.OS는 운영 빌드에서만 글자로 바뀌어, 개발 빌드에서도 바뀌는 process.env.EXPO_OS 하나로 씁니다.',
  },
  routerSetParams: {
    object: 'router',
    property: 'setParams',
    message:
      'router.setParams는 use-*-params.ts 훅과 공용 훅에서만 부릅니다. useRouteParams의 setParams를 쓰세요.',
  },
  alert: {
    object: 'Alert',
    property: 'alert',
    message: 'Alert.alert 대신 useConfirmBottomSheet를 씁니다.',
  },
  objectAssign: {
    object: 'Object',
    property: 'assign',
    message:
      'Object.assign을 쓰지 않습니다. 네임스페이스 조각은 X.Part = function Part로 달고, 객체 합치기는 펼침({ ...a, ...b })으로 씁니다.',
  },
  modelOptional: {
    property: 'optional',
    message:
      '모델의 "없음"은 .nullable() 하나입니다. 생략된 칸은 mapper와 schemas/가 null로 바꿉니다(docs/conventions/nullish.md).',
  },
  // ts-pattern의 P.nullish는 스키마가 아니라 match 패턴이다
  modelNullish: {
    property: 'nullish',
    allowObjects: ['P'],
    message:
      '모델의 "없음"은 .nullable() 하나입니다. 생략된 칸은 mapper와 schemas/가 null로 바꿉니다(docs/conventions/nullish.md).',
  },
  zodStrip: {
    property: 'strip',
    message: 'Zod 4의 z.object는 모르는 키를 이미 버립니다. .strip()을 쓰지 않습니다.',
  },
  hasCode: {
    property: 'hasCode',
    message:
      '서버 오류는 domains/{feature}.error.ts의 이름 있는 판별 함수로만 읽으세요. isApiError와 hasCode를 이 파일에서 직접 쓰지 않습니다.',
  },
  keyboardListener: {
    object: 'Keyboard',
    property: 'addListener',
    message:
      '키보드 위치는 react-native-keyboard-controller로 따라갑니다. Keyboard.addListener 타이밍으로 흉내 내지 않습니다(docs/architecture/ui.md).',
  },
  zodObject: {
    object: 'z',
    property: 'object',
    message: 'route 파라미터 스키마는 훅 파일이 아니라 schemas/{name}-params.schema.ts에 둡니다.',
  },
};

/** 업무 코드에서 막는 전역. 바깥 호출은 어댑터가, 기다림은 작업 큐와 abort signal이 맡는다 */
export const RESTRICTED_SERVER_GLOBALS = [
  'error',
  {
    name: 'fetch',
    message:
      'requestVendorJson이나 OutboundPolicy를 거칩니다. 맨 fetch에는 시간 제한과 재시도가 없습니다.',
  },
  {
    name: 'setTimeout',
    message: '늦출 일은 작업 큐에, 시간 제한은 AbortSignal.timeout에 맡깁니다.',
  },
  { name: 'setInterval', message: '되풀이할 일은 작업 큐의 schedule에 맡깁니다.' },
];

/**
 * 뒤의 override가 앞 목록을 통째로 바꾸므로 층마다 전체 목록을 만들어 준다
 * @param {...string} names
 * @returns {import('oxlint').DummyRuleMap['no-restricted-imports']}
 */
export function restrictedImports(...names) {
  const bans = names.map((name) => IMPORT_BANS[name]);
  return [
    'error',
    {
      paths: bans.filter((ban) => ban.name != null),
      patterns: bans.filter((ban) => ban.regex != null),
    },
  ];
}

/**
 * @param {...string} names
 * @returns {import('oxlint').DummyRuleMap['no-restricted-properties']}
 */
export function restrictedProperties(...names) {
  return ['error', ...names.map((name) => PROPERTY_BANS[name])];
}
