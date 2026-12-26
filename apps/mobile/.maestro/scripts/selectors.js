// 흐름이 찾는 화면 요소의 단 하나의 원천(Maestro runScript, GraalJS). 앱의 testID·문구가 바뀌면 이 파일만 고친다.
// ids는 앱 testID(`<feature>-<element>[-<action>]`)이고 묶음 이름은 앱 기능 이름이다. 목록 행처럼 id가 붙는 것은 함수다.
// labels는 testID를 받지 않는 네이티브 헤더 버튼·시스템 창·다른 앱의 글자(ko|en 정규식)다.
// 묶음 위 주석은 그 testID·문구가 사는 앱 파일이다(apps/mobile 기준).
// docs: https://docs.maestro.dev/get-started/supported-platform/react-native

output.ids = {
  // src/shared/ui/hint-popover/hint-popover.tsx
  hint: {
    popover: 'hint-popover',
    close: 'hint-popover-close',
  },
  // app/_layout.tsx, src/shared/ui/offline-banner/offline-banner.tsx,
  // src/shared/ui/query-error-boundary/query-error-fallback.tsx
  app: {
    rootError: 'root-error-fallback',
    offlineBanner: 'offline-banner',
    queryErrorRetry: 'query-error-retry',
  },
  // Android 시스템 권한 창의 거절 버튼
  system: {
    androidPermissionDeny: 'com.android.permissioncontroller:id/permission_deny_button',
  },
  // app/(auth)/login.tsx, app/(auth)/email-login.tsx
  auth: {
    emailEntry: 'login-email-entry',
    emailInput: 'email-login-email',
    passwordInput: 'email-login-password',
    submitButton: 'email-login-submit',
  },
  // app/(app)/(tabs)/(todos)/feed/index.tsx
  feed: {
    screen: 'feed-screen',
  },
  // app/(app)/whats-new/index.tsx
  whatsNew: {
    screen: 'whats-new-screen',
  },
  // src/features/planning/todo/components/my-todo-row.tsx(행), todo-group.tsx(추가),
  // src/features/planning/composer/components/todo-create-form.tsx(추가 시트),
  // src/features/planning/todo/components/todo-actions-bottom-sheet.tsx(더보기),
  // app/(app)/todo/[todoId]/index.tsx(상세)
  todo: {
    addButton: (categoryId) => 'todo-add-' + categoryId,
    addSheet: 'todo-add-sheet',
    titleInput: 'todo-add-title-input',
    submitButton: 'todo-add-submit',
    // src/features/planning/todo/components/todo-schedule-chips.tsx(더 보기 칩), todo-more-options.tsx(반복 줄)
    moreOptions: 'todo-chip-more',
    repeatOption: 'todo-more-repeat',
    checkbox: (todoId) => 'todo-checkbox-' + todoId,
    moreButton: (todoId) => 'todo-more-' + todoId,
    deleteAction: 'todo-action-delete',
    // src/features/planning/todo/components/todo-carry-over-card.tsx
    carryOverMove: 'todo-carry-over-move',
    detail: 'todo-detail',
    // src/features/planning/todo/components/todo-search-list.tsx
    searchResult: (todoId) => 'todo-search-result-' + todoId,
  },
  // src/features/planning/todo/components/calendar/calendar-title-bar.tsx(보기 전환),
  // src/features/planning/todo/components/calendar/calendar-year-pager.tsx(올해의 달)
  calendar: {
    viewTab: (view) => 'calendar-view-' + view,
    yearMonth: (month) =>
      'calendar-year-month-' +
      new Date().getFullYear() +
      '-' +
      String(month).padStart(2, '0') +
      '-01',
  },
  // src/features/engagement/comment/components/todo-comment-form.tsx(작성 칸은 이어 쓰기 순서마다 index),
  // src/features/engagement/comment/components/todo-comment-row.tsx(본문), todo-comment-like-button.tsx(좋아요)
  comment: {
    input: (index) => 'todo-comment-input-' + index,
    submitButton: 'todo-comment-submit',
    body: (commentId) => 'todo-comment-body-' + commentId,
    likeButton: (commentId) => 'todo-comment-like-' + commentId,
  },
  // src/features/planning/category/components/category-list.tsx(목록의 줄),
  // src/features/planning/category/components/category-edit-bottom-sheet.tsx(삭제 버튼),
  // src/features/planning/category/components/category-icon-input.tsx(그림 고르기),
  // src/features/planning/category/components/category-delete-bottom-sheet.tsx(삭제 시트),
  // src/features/planning/category/components/category-picker.tsx(옮길 카테고리 고르기)
  category: {
    row: (categoryId) => 'category-row-' + categoryId,
    iconOption: (icon) => 'category-icon-option-' + icon,
    editDelete: 'category-edit-delete',
    editSubmit: 'category-edit-submit',
    deleteSheet: 'category-delete-sheet',
    handlingOption: (todoHandling) => 'category-delete-handling-' + todoHandling,
    moveTargetRow: 'category-delete-move-target',
    submitButton: 'category-delete-submit',
    pickOption: (categoryId) => 'category-select-option-' + categoryId,
  },
  // app/(app)/onboarding/notifications.tsx, app/(app)/(tabs)/(me,todos)/notifications/index.tsx,
  // src/features/notification/components/notification-list.tsx(행, 알림 type마다),
  // src/features/notification/components/push-permission-settings.tsx(기기 권한 줄의 값·버튼)
  notification: {
    onboardingScreen: 'push-onboarding-screen',
    inbox: 'notification-inbox',
    item: (type) => 'notification-item-' + type,
    permissionStatus: 'push-permission-status',
  },
  // app/(app)/(tabs)/(me,todos)/friends/add.tsx
  friend: {
    tagInput: 'friend-tag-input',
    tagSubmit: 'friend-tag-submit',
  },
  // app/invite/index.tsx, src/features/social/invite/components/invite-card-actions.tsx,
  // app/(app)/invite-welcome/[friendId].tsx
  invite: {
    codeInput: 'invite-code-input',
    codeSubmit: 'invite-code-submit',
    redeemButton: 'invite-card-redeem',
    welcomeSheet: 'invite-welcome-sheet',
    welcomeOpenFriendFeed: 'invite-welcome-open-friend-feed',
  },
  // src/bootstrap/navigation/subscription-checkout.tsx
  subscription: {
    paywall: 'subscription-paywall',
  },
  // src/features/identity/consent/components/ai-consent-prompt.tsx
  consent: {
    agree: 'ai-consent-agree',
  },
  // src/features/voice/components/quick-voice-button.tsx(할 일 화면의 고양이), mic-blocked-note.tsx(권한 쪽지),
  // voice-note-list.tsx(녹음 줄), voice-note-result/voice-note-result.tsx(결과 탭)
  voice: {
    catButton: 'quick-voice-button',
    openPermissionSettings: 'quick-voice-permission-settings',
    noteRow: 'voice-note-draft',
    summaryTab: 'voice-note-tab-summary',
    transcriptTab: 'voice-note-tab-transcript',
  },
  // app/(app)/suggestions/index.tsx, src/features/assistant/suggestion/components/sample-suggestion-list.tsx
  suggestions: {
    status: 'suggestions-status',
  },
  // src/features/insights/report/components/first-report.tsx, report-list.tsx, activity-report.tsx, sample-activity-report.tsx,
  // app/(app)/(tabs)/(me,todos)/reports/sample.tsx
  report: {
    firstOffer: 'first-report-offer',
    firstCreate: 'first-report-create',
    thisWeekRecord: 'report-this-week-record',
    summary: 'report-summary',
    dailyChart: 'report-daily-chart',
    hourChart: 'report-hour-chart',
    freeSubscribe: 'report-free-subscribe',
    sampleLatest: 'report-sample-latest',
    sampleNotice: 'report-sample-notice',
    sampleSubscribe: 'report-sample-subscribe',
  },
  // app/(app)/(tabs)/(me,todos)/todo-import/index.tsx(단계 틀·다음·가져오기),
  // src/features/planning/todo-import/components/todo-import-undo-button.tsx
  todoImport: {
    permissionStep: 'todo-import-step-permission',
    calendarsStep: 'todo-import-step-calendars',
    categoriesStep: 'todo-import-step-categories',
    optionsStep: 'todo-import-step-options',
    // 캘린더·넣을 곳 단계의 아래 버튼
    next: 'todo-import-next',
    start: 'todo-import-start',
    undo: 'todo-import-undo',
  },
};

// 서버가 준 글자(알림 제목·사람 이름)를 정규식 특수 문자째 그대로, 앞뒤 다른 글자와 함께 찾는다.
// iOS 알림 배너는 앱 이름·제목·본문이 접근성 라벨 하나로 묶여 부분 일치로 찾는다
output.containing = (text) => '.*' + text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&') + '.*';

output.labels = {
  // 네이티브 헤더 툴바 버튼(testID를 받지 않는다). src/shared/i18n/locales/*/common.json actions
  header: {
    close: '닫기|Close',
    save: '저장|Save',
  },
  // iOS 시스템 창. 개발 빌드 오류 창(LogBox)은 화면을 덮어도 뒤 요소가 보여 id 확인만으로는 오류를 놓친다
  system: {
    savePasswordNotNow: '지금 안 함|Not Now',
    allowNotifications: '허용|Allow',
    denyNotifications: '허용 안 함|Don.t Allow',
    devErrorOverlay: 'Uncaught Error|Render Error',
    // 확인 필요: 개발 빌드가 콜드 스타트에 번들 대신 expo-dev-client launcher를 띄울 때의 제목
    devLauncher: 'Development servers|DEVELOPMENT SERVERS',
  },
  // 헤더 버튼·검색 칸은 네이티브라 testID를 받지 않는다. src/shared/i18n/locales/*/todo-search.json(openLabel, placeholder),
  // common.json(actions.undo)
  todo: {
    openSearch: '할 일 검색|Search to-dos',
    searchField: '\\s*(할 일 제목으로 검색|Search to-do titles)',
    undo: '되돌리기|Undo',
    // src/features/planning/todo/components/todo-repeat-picker.tsx, todo.json picker
    repeatCustom: '직접 고르기|Custom',
    repeatEveryTwoWeeks: '2주마다|2 weeks',
  },
  // src/shared/i18n/locales/*/common.json calendar(달력 제목 줄의 화살표)
  calendar: {
    nextMonth: '다음 달|Next month',
  },
  // src/shared/i18n/locales/*/notification.json permission(기기 알림 권한 줄)
  notification: {
    // 안내 줄은 접근성 요소 하나로 묶여 라벨이 "제목, 설명, 버튼"이라 부분 일치로 찾는다
    deviceOffTitle: '.*(기기 알림이 꺼져 있어요|Device notifications are off).*',
    granted: '허용됨|Allowed',
    openSettings: '기기 설정 열기|Open device settings',
    // notification.json marketingOptIn.later(완료 뒤 뜨는 마케팅 알림 동의 시트)
    marketingOptInLater: '나중에|Not now',
  },
  // mutation 실패 토스트. src/shared/errors/infra-error.ts NetworkError → src/shared/i18n/locales/*/common.json infraErrors.network
  app: {
    // common.json actions.confirm
    confirm: '확인|OK',
    networkError: '인터넷 연결을 확인해주세요|Please check your internet connection',
  },
  // src/shared/i18n/locales/*/errors.json FOLLOW_0901(같은 친구 요청을 두 번 보냈을 때의 토스트)
  friend: {
    alreadyRequested: '이미 친구 요청을 보냈어요|Friend request already sent',
  },
  // iOS 캘린더 앱(com.apple.mobilecal). 가져오기 흐름이 기기에 일정을 심을 때만 쓴다
  iosCalendar: {
    appId: 'com.apple.mobilecal',
    welcomeContinue: 'Continue|계속',
    addButtonId: 'add-plus-button',
    saveButton: 'Done|Add|완료|추가',
    titleField: 'Title|제목',
  },
  // app/(app)/(tabs)/(me,todos)/todo-import/index.tsx·[importId].tsx, src/shared/i18n/locales/*/todo-import.json.
  // 단계·다음·가져오기·되돌리기 버튼은 ids.todoImport로 찾고, 여기는 상태마다 다른 글자와 확인 시트(testID 없음)의 글자다
  todoImport: {
    completedTitle: '할 일 \\d+개를 가져왔어요|Imported \\d+ to-dos?',
    // 되돌리기 확인 시트의 확인 버튼(src/shared/ui/confirm-bottom-sheet/confirm-bottom-sheet.tsx)
    undoButton: '되돌리기|Undo',
    undoConfirmTitle: '가져온 할 일을 되돌릴까요\\?|Undo this import\\?',
    cancelButton: '취소|Cancel',
    undoneTitle: '할 일 \\d+개를 되돌렸어요|Removed \\d+ imported to-dos?',
    permissionDeniedTitle: '캘린더 접근이 꺼져 있어요|Calendar access is off',
    permissionContinue: '계속|Continue',
    openSettings: '설정 열기|Open Settings',
  },
  // src/features/weather/components/weather-hero.tsx(hero.summary 접근성 라벨 "곳, 지금 기온, 날씨"),
  // src/features/weather/components/weather-location-prompt.tsx, src/shared/i18n/locales/*/weather.json
  weather: {
    // 할 일 화면 머리의 날씨 버튼도 "날씨 보기, 지금 …"이라 그 앞말은 뺀다
    heroSummary: '(?!날씨 보기|View weather).+, (지금 .+, .+|.+ now, .+)',
    locationAskTitle: '지금 있는 곳 날씨를 보여드릴게요|See your local weather',
    locationDeniedTitle: '설정에서 위치를 켜주세요|Turn on location in Settings',
    continueButton: '계속|Continue',
    openSettings: '설정 열기|Open Settings',
  },
  // src/features/insights/report/components/report-list.tsx(report.card.viewDetail, src/shared/i18n/locales/*/ai.json)
  report: {
    viewDetail: '자세히 보기|View details',
    // ai.json report.first.failure.noTodosLastWeek
    firstWithoutTodos: '지난주에 적은 할 일이 없어서.*|You had no to-dos last week.*',
  },
  // src/features/voice/components/mic-blocked-note.tsx, src/shared/i18n/locales/*/voice.json actions
  voice: {
    typeInstead: '직접 입력|Type instead',
  },
  // src/features/insights/achievement/components/cat-badge-list.tsx(접근성 라벨 nearestLabel), cat-badge-bottom-sheet.tsx,
  // src/shared/i18n/locales/*/achievement.json catBadges
  achievement: {
    nearestCat: '다음에 만날 고양이, .+|Next cat to meet, .+',
    startNow: '할 일 하러 가기|Go to my to-dos',
  },
  // src/shared/i18n/locales/*/memo.json export.action. 파일 이름은 iOS가 확장자를 떼고 보일 수 있다
  memo: {
    exportAction: '메모 내보내기|Export memos',
    exportedFile: '.*aido-memos.*',
  },
};
