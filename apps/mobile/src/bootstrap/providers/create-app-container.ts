import { createSessionQueryCache } from '@src/bootstrap/query/session-query-cache';
import { createTodoCategoryQueryCache } from '@src/bootstrap/query/todo-category-query-cache';
import { createTodoDeletionQueryCache } from '@src/bootstrap/query/todo-deletion-query-cache';
import { createTodoImportQueryCache } from '@src/bootstrap/query/todo-import-query-cache';
import { createVoiceNoteDigestConsent } from '@src/bootstrap/query/voice-note-digest-consent';
import type { AppIconGateway } from '@src/core/ports/app-icon-gateway';
import type { AppLifecycleGateway } from '@src/core/ports/app-lifecycle-gateway';
import type { AppLogger } from '@src/core/ports/app-logger';
import type { AppStoreListingGateway } from '@src/core/ports/app-store-listing-gateway';
import type { AppStoreReviewGateway } from '@src/core/ports/app-store-review-gateway';
import type { ClipboardGateway } from '@src/core/ports/clipboard-gateway';
import type { DeviceIdStore } from '@src/core/ports/device-id-store';
import type { DeviceTraits } from '@src/core/ports/device-traits';
import type { ErrorReporter } from '@src/core/ports/error-reporter';
import type { ExternalLinkGateway } from '@src/core/ports/external-link-gateway';
import type { HapticsGateway } from '@src/core/ports/haptics-gateway';
import type { HttpClient } from '@src/core/ports/http-client';
import type { IdGenerator } from '@src/core/ports/id-generator';
import type { IncomingLinkGateway } from '@src/core/ports/incoming-link-gateway';
import type { InstallReferrerGateway } from '@src/core/ports/install-referrer-gateway';
import type { InstallationIdGateway } from '@src/core/ports/installation-id-gateway';
import type { JsonFetcher } from '@src/core/ports/json-fetcher';
import type { KeyValueStorage } from '@src/core/ports/key-value-storage';
import type { LocalFileSystem } from '@src/core/ports/local-file-system';
import type { LocationGateway } from '@src/core/ports/location-gateway';
import type { NativeApplicationMetadataGateway } from '@src/core/ports/native-application-metadata-gateway';
import type { NetworkStatusGateway } from '@src/core/ports/network-status-gateway';
import type { ObservableSyncStorage } from '@src/core/ports/observable-sync-storage';
import type { PurchasesGateway } from '@src/core/ports/purchases-gateway';
import type { PushNotificationGateway } from '@src/core/ports/push-notification-gateway';
import type { ScreenOrientationGateway } from '@src/core/ports/screen-orientation-gateway';
import type { SocialAuthGateway } from '@src/core/ports/social-auth-gateway';
import type { SocialShareGateway } from '@src/core/ports/social-share-gateway';
import type { SpeechRecognizer } from '@src/core/ports/speech-recognizer';
import type { EnumerableSyncStorage } from '@src/core/ports/sync-storage';
import type { SystemShareGateway } from '@src/core/ports/system-share-gateway';
import type { TodoImportSource } from '@src/core/ports/todo-import-source';
import type { RefreshTokensRequest } from '@src/core/ports/token-refresher';
import type { TokenStore } from '@src/core/ports/token-store';
import type { VendorIdGateway } from '@src/core/ports/vendor-id-gateway';
import type { ViewCaptureGateway } from '@src/core/ports/view-capture-gateway';
import type { SessionEpoch } from '@src/core/session/session-epoch';
import { createSignOutEpoch } from '@src/core/session/sign-out-epoch';
import { AppVersionApi } from '@src/features/app-config/app-version/apis/app-version.api';
import { WhatsNewCampaignApi } from '@src/features/app-config/whats-new/apis/whats-new-campaign.api';
import { createWhatsNewRepository } from '@src/features/app-config/whats-new/repositories/whats-new.repository';
import { SuggestionApi } from '@src/features/assistant/suggestion/apis/suggestion.api';
import { EntitlementApi } from '@src/features/billing/subscription/apis/entitlement.api';
import { upsellDismissalStoredValue } from '@src/features/billing/subscription/schemas/upsell-dismissal-storage.schema';
import { PurchasesSession } from '@src/features/billing/subscription/services/purchases.session';
import { SubscriptionService } from '@src/features/billing/subscription/services/subscription.service';
import { activationProgressStoredValue } from '@src/features/device/activation/schemas/activation-progress-storage.schema';
import { ActivationService } from '@src/features/device/activation/services/activation.service';
import { AppIconService } from '@src/features/device/app-icon/services/app-icon.service';
import { createCoachmarkRepository } from '@src/features/device/coachmark/repositories/coachmark.repository';
import { createStoreReviewRepository } from '@src/features/device/store-review/repositories/store-review.repository';
import { StoreReviewService } from '@src/features/device/store-review/services/store-review.service';
import {
  type WidgetBridge,
  WidgetSyncService,
} from '@src/features/device/widget/services/widget-sync.service';
import { TodoCommentApi } from '@src/features/engagement/comment/apis/todo-comment.api';
import { AuthApi } from '@src/features/identity/auth/apis/auth.api';
import { createPendingRevocationRepository } from '@src/features/identity/auth/repositories/pending-revocation.repository';
import { LogOutDeviceService } from '@src/features/identity/auth/services/log-out-device.service';
import { SessionCleanupService } from '@src/features/identity/auth/services/session-cleanup.service';
import { SessionRevocationService } from '@src/features/identity/auth/services/session-revocation.service';
import { SignInService } from '@src/features/identity/auth/services/sign-in.service';
import { UserDeviceDataService } from '@src/features/identity/auth/services/user-device-data.service';
import { createAuthSessionStore } from '@src/features/identity/auth/stores/auth-session.store';
import { createLoginEmailHandoffStore } from '@src/features/identity/auth/stores/login-email-handoff.store';
import { ConsentApi } from '@src/features/identity/consent/apis/consent.api';
import { PreferenceApi } from '@src/features/identity/preference/apis/preference.api';
import { UserApi } from '@src/features/identity/user/apis/user.api';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { createMyPagePaneLayoutStore } from '@src/features/identity/user/stores/my-page-pane-layout.store';
import { AchievementApi } from '@src/features/insights/achievement/apis/achievement.api';
import { catBadgeCelebrationStoredValue } from '@src/features/insights/achievement/schemas/cat-badge-celebration-storage.schema';
import { ReportApi } from '@src/features/insights/report/apis/report.api';
import { MemoApi } from '@src/features/notes/memo/apis/memo.api';
import { memoExportNoticeStoredValue } from '@src/features/notes/memo/schemas/memo-export-notice-storage.schema';
import { MemoExportService } from '@src/features/notes/memo/services/memo-export.service';
import { NotificationApi } from '@src/features/notification/apis/notification.api';
import { PushDeviceApi } from '@src/features/notification/apis/push-device.api';
import { createPushRegistrationRepository } from '@src/features/notification/repositories/push-registration.repository';
import { deviceTimezoneStoredValue } from '@src/features/notification/schemas/device-timezone-storage.schema';
import { marketingPushPromptStoredValue } from '@src/features/notification/schemas/marketing-push-prompt-storage.schema';
import { pushNoticeDismissedAtStoredValue } from '@src/features/notification/schemas/push-notice-dismissed-at-storage.schema';
import { pushPermissionDeferredAtStoredValue } from '@src/features/notification/schemas/push-permission-deferred-at-storage.schema';
import { DeviceIdService } from '@src/features/notification/services/device-id.service';
import { NotificationBadgeService } from '@src/features/notification/services/notification-badge.service';
import { PushRegistrationService } from '@src/features/notification/services/push-registration.service';
import { createPushNotificationEntryStore } from '@src/features/notification/stores/push-notification-entry.store';
import { createPushOnboardingGuardStore } from '@src/features/notification/stores/push-onboarding-guard.store';
import { TodoCategoryApi } from '@src/features/planning/category/apis/todo-category.api';
import { TodoImportApi } from '@src/features/planning/todo-import/apis/todo-import.api';
import { todoImportFeedEntryStoredValue } from '@src/features/planning/todo-import/schemas/todo-import-feed-entry-storage.schema';
import { TodoImportUploadSession } from '@src/features/planning/todo-import/services/todo-import-upload.session';
import { SubTodoApi } from '@src/features/planning/todo/apis/sub-todo.api';
import { TodoApi } from '@src/features/planning/todo/apis/todo.api';
import { carryOverDismissedDateStoredValue } from '@src/features/planning/todo/schemas/todo-carry-over-storage.schema';
import { TodoDeletionSession } from '@src/features/planning/todo/services/todo-deletion.session';
import { createTodoHighlightStore } from '@src/features/planning/todo/stores/todo-highlight.store';
import { FriendApi } from '@src/features/social/friend/apis/friend.api';
import { InviteApi } from '@src/features/social/invite/apis/invite.api';
import { allDoneBannerStoredValue } from '@src/features/social/invite/schemas/all-done-banner-storage.schema';
import { pawPrintCelebrationStoredValue } from '@src/features/social/invite/schemas/paw-print-celebration-storage.schema';
import { pendingRedemptionStoredValue } from '@src/features/social/invite/schemas/pending-redemption-storage.schema';
import { InviteShareService } from '@src/features/social/invite/services/invite-share.service';
import { InviteService } from '@src/features/social/invite/services/invite.service';
import { PendingRedemptionService } from '@src/features/social/invite/services/pending-redemption.service';
import type { InviteLinkOpenedStore } from '@src/features/social/invite/stores/invite-link-opened.store';
import { ModerationApi } from '@src/features/social/moderation/apis/moderation.api';
import { TodoNudgeApi } from '@src/features/social/nudge/apis/todo-nudge.api';
import { InquiryApi } from '@src/features/support/inquiry/apis/inquiry.api';
import { VoiceApi } from '@src/features/voice/apis/voice.api';
import { createVoiceNoteDraftRepository } from '@src/features/voice/repositories/voice-note-draft.repository';
import { createVoiceRecordingRepository } from '@src/features/voice/repositories/voice-recording.repository';
import { QuickVoiceDraftService } from '@src/features/voice/services/quick-voice-draft.service';
import { VoiceNoteDigestSession } from '@src/features/voice/services/voice-note-digest.session';
import { VoiceNoteStorageService } from '@src/features/voice/services/voice-note-storage.service';
import { WeatherApi } from '@src/features/weather/apis/weather.api';
import { WeatherLocationService } from '@src/features/weather/services/weather-location.service';
import {
  clearFeatureAttributions,
  createFeatureAttributionStore,
} from '@src/shared/analytics/feature-attribution';
import { createAppAnalytics, type AppAnalytics } from '@src/shared/analytics/track';
import { getNowInstant, readLocalDateState } from '@src/shared/date/clock';
import { createDraftRepository } from '@src/shared/draft/draft.repository';
import { DraftService } from '@src/shared/draft/draft.service';
import { removeStoredValue } from '@src/shared/storage/define-stored-value';
import { createAppMinuteClock } from '@src/shared/stores/minute-clock-store';
import type { QueryClient } from '@tanstack/react-query';

import {
  disabledQueryCacheStorage,
  type QueryCacheStorage,
} from '../query/query-cache-persistence';
import { markPendingStorageCleanup } from '../startup/pending-storage-cleanup';
import type { DIContainer } from './di-context';

/** 조립에 넣는 것. 운영은 `composition-root`가 프로세스에 한 번 만들고, 테스트는 `createTestPorts`의 stub이다 */
export interface AppContainerPorts {
  logger: AppLogger;
  analytics: AppAnalytics;
  errorReporter: ErrorReporter;
  haptics: HapticsGateway;
  idGenerator: IdGenerator;
  speechRecognizer: SpeechRecognizer;
  /** 스토어 결제 SDK. 화면은 `SubscriptionService`로만 쓴다 */
  purchases: PurchasesGateway;
  pushNotification: PushNotificationGateway;
  /** SecureStore. 회수 대기와 푸시 등록 기록을 둔다 */
  storage: KeyValueStorage;
  /** 토큰 키를 아는 유일한 곳. 지우면 `sessionEpoch`가 오른다 */
  tokenStore: TokenStore;
  /** 토큰이 지워질 때마다 올라가는 세션 세대 */
  sessionEpoch: SessionEpoch;
  /** 로그인 전에도 부르는 API(로그인, 초대 코드, 공개 알림) */
  publicHttpClient: HttpClient;
  /** 토큰을 붙이고, 401이면 프로세스에 하나인 토큰 갱신기로 갱신한 뒤 다시 보낸다 */
  authHttpClient: HttpClient;
  /** API envelope 없는 원문 JSON(app-config) */
  jsonFetcher: JsonFetcher;
  /** 오프라인 로그아웃 뒤 서버 세션을 풀 때 갱신 토큰으로 보낸다 */
  requestRefresh: RefreshTokensRequest;
  socialAuth: SocialAuthGateway;
  socialShare: SocialShareGateway;
  systemShare: SystemShareGateway;
  clipboard: ClipboardGateway;
  externalLink: ExternalLinkGateway;
  incomingLink: IncomingLinkGateway;
  appLifecycle: AppLifecycleGateway;
  networkStatus: NetworkStatusGateway;
  viewCapture: ViewCaptureGateway;
  screenOrientation: ScreenOrientationGateway;
  deviceTraits: DeviceTraits;
  deviceLocation: LocationGateway;
  todoImportSource: TodoImportSource;
  applicationMetadata: NativeApplicationMetadataGateway;
  appStoreListing: AppStoreListingGateway;
  appStoreReview: AppStoreReviewGateway;
  appIcon: AppIconGateway;
  installReferrer: InstallReferrerGateway;
  installationId: InstallationIdGateway;
  vendorId: VendorIdGateway;
  deviceIdStore: DeviceIdStore;
  /** 녹음 파일(기기 밖으로 나가지 않는다)과 다른 앱에 건넬 글 */
  localFileSystem: LocalFileSystem;
  widgetBridge: WidgetBridge;
  /** 기기 저장소. 키별 구독과 키 목록을 준다 */
  syncStorage: ObservableSyncStorage & Pick<EnumerableSyncStorage, 'keys'>;
  /** 로그아웃 때 비우는 암호화 저장소. 초안, 녹음 초안, 계정 범위 저장 값이 함께 쓴다 */
  draftStorage: EnumerableSyncStorage & ObservableSyncStorage;
  /** 오프라인 조회 캐시. 암호화 저장소를 열지 못하면 null이고 기기에 남기지 않는다 */
  queryCacheStorage: QueryCacheStorage | null;
  queryClient: QueryClient;
  platform: 'ios' | 'android';
  /** 운영 알림에서 구독 이벤트의 기기를 보도록 결제 SDK에 붙인다 */
  deviceModel: string | null;
  getTimezone: () => string;
  /** 요청 헤더(Accept-Language)와 같은 값 */
  getLanguage: () => string;
  /** 센 초대 링크 열림. 루트 "다시 시도"로 컨테이너를 새로 만들어도 같은 링크를 다시 세지 않게 프로세스에 하나다 */
  inviteLinkOpenedStore: InviteLinkOpenedStore;
}

/** 포트로 Service·저장소를 만들기만 한다. 구독·타이머·저장소 쓰기는 쓰는 Provider·훅의 effect가 맡는다 */
export function createAppContainer(ports: AppContainerPorts): DIContainer {
  const {
    logger,
    errorReporter,
    publicHttpClient,
    authHttpClient,
    tokenStore,
    sessionEpoch,
    syncStorage,
    draftStorage,
    pushNotification,
  } = ports;
  const analytics = createAppAnalytics(ports.analytics, logger);
  const queryCacheStorage = ports.queryCacheStorage ?? disabledQueryCacheStorage;
  // 암호화 저장소를 열지 못한 실행은 디스크에 남은 조회 캐시·초안을 읽지도 지우지도 못해 다음에 열 때 지우도록 표시한다
  const isEncryptedStorageOpen = ports.queryCacheStorage != null;

  const signOutEpoch = createSignOutEpoch();
  const draftService = new DraftService(
    createDraftRepository(draftStorage),
    getNowInstant,
    signOutEpoch.current,
  );
  const authApi = new AuthApi({ publicHttpClient, authHttpClient });
  const inviteApi = new InviteApi({ publicHttpClient, authHttpClient });
  const sessionRevocationService = new SessionRevocationService({
    repository: createPendingRevocationRepository(ports.storage),
    requestRefresh: ports.requestRefresh,
    authApi,
    logger,
    now: getNowInstant,
  });

  const whatsNewRepository = createWhatsNewRepository(syncStorage);
  const coachmarkRepository = createCoachmarkRepository(syncStorage);
  const storeReviewRepository = createStoreReviewRepository(syncStorage);

  const pendingRedemptionService = new PendingRedemptionService(syncStorage, ports.installReferrer);

  const pushRegistrationService = new PushRegistrationService({
    gateway: pushNotification,
    pushDeviceApi: new PushDeviceApi({ authHttpClient, publicHttpClient }),
    deviceIdService: new DeviceIdService({
      store: ports.deviceIdStore,
      vendorId: ports.vendorId,
      idGenerator: ports.idGenerator,
      platform: ports.platform,
    }),
    registrationRepository: createPushRegistrationRepository(ports.storage),
    logger,
    getTimezone: ports.getTimezone,
    getLanguage: ports.getLanguage,
    sessionEpoch,
    now: getNowInstant,
  });

  const purchasesSession = new PurchasesSession({
    purchases: ports.purchases,
    logger,
    analytics,
    subscriberAttributes: {
      appVersion: ports.applicationMetadata.getInstallation()?.currentVersion ?? null,
      deviceModel: ports.deviceModel,
    },
  });

  const getTodayKey = () =>
    readLocalDateState({ timezone: ports.getTimezone() }).currentLocalDateKey;

  // 녹음은 기기 밖으로 나가지 않는다. 초안은 암호화 초안 저장소, 녹음은 문서 폴더에 둔다
  const voiceNoteDraftRepository = createVoiceNoteDraftRepository({
    storage: draftStorage,
    isStorageOpen: isEncryptedStorageOpen,
    logger,
  });
  const voiceRecordingRepository = createVoiceRecordingRepository(ports.localFileSystem, logger);
  const voiceNoteStorageService = new VoiceNoteStorageService({
    drafts: voiceNoteDraftRepository,
    recordings: voiceRecordingRepository,
    now: getNowInstant,
  });

  const voiceApi = new VoiceApi(authHttpClient);
  const voiceNoteDigestSession = new VoiceNoteDigestSession({
    voiceApi,
    drafts: voiceNoteDraftRepository,
    idGenerator: ports.idGenerator,
    appLifecycle: ports.appLifecycle,
    networkStatus: ports.networkStatus,
    aiConsent: createVoiceNoteDigestConsent(ports.queryClient),
    now: getNowInstant,
    getTodayKey,
  });

  const memoApi = new MemoApi(authHttpClient);
  const memoExportService = new MemoExportService({
    memoApi,
    drafts: draftService,
    files: ports.localFileSystem,
    systemShare: ports.systemShare,
    idGenerator: ports.idGenerator,
    readSessionEpoch: sessionEpoch.current,
    readSignOutEpoch: signOutEpoch.current,
    readAccountId: () => getCachedMe(ports.queryClient)?.id ?? null,
  });

  const weatherApi = new WeatherApi(authHttpClient, logger);

  const todoImportApi = new TodoImportApi(authHttpClient);

  const todoApi = new TodoApi(authHttpClient);
  const subTodoApi = new SubTodoApi(authHttpClient);
  const todoDeletionSession = new TodoDeletionSession({
    todoApi,
    subTodoApi,
    queryCache: createTodoDeletionQueryCache(ports.queryClient),
    appLifecycle: ports.appLifecycle,
    sessionEpoch,
  });

  // 순서는 `DIContainer`·di-context 훅과 같다: shared, 포트, 기능 층 표(1 → 4)
  return {
    logger,
    analytics,
    errorReporter,
    haptics: ports.haptics,
    featureAttribution: createFeatureAttributionStore(syncStorage, getNowInstant),
    draftService,
    externalLink: ports.externalLink,
    incomingLink: ports.incomingLink,
    systemShare: ports.systemShare,
    clipboard: ports.clipboard,
    appLifecycle: ports.appLifecycle,
    minuteClock: createAppMinuteClock({ appLifecycle: ports.appLifecycle, now: getNowInstant }),
    syncStorage,
    accountSyncStorage: draftStorage,

    todoImportSource: ports.todoImportSource,
    applicationMetadata: ports.applicationMetadata,
    socialAuth: ports.socialAuth,
    appStoreListing: ports.appStoreListing,
    networkStatus: ports.networkStatus,
    viewCapture: ports.viewCapture,
    screenOrientation: ports.screenOrientation,
    deviceTraits: ports.deviceTraits,
    idGenerator: ports.idGenerator,
    speechRecognizer: ports.speechRecognizer,
    pushNotification,
    tokenStore,
    sessionEpoch,
    signOutEpoch,
    queryCacheStorage,

    authApi,
    authSessionStore: createAuthSessionStore(),
    loginEmailHandoffStore: createLoginEmailHandoffStore(),
    signInService: new SignInService({
      authApi,
      sessionEpoch,
      tokenStore,
      socialAuth: ports.socialAuth,
      deviceType: ports.platform === 'ios' ? 'IOS' : 'ANDROID',
      logger,
    }),
    sessionCleanupService: new SessionCleanupService({
      queryCache: createSessionQueryCache(ports.queryClient),
      persistedQueryCache: isEncryptedStorageOpen
        ? queryCacheStorage
        : { clear: () => markPendingStorageCleanup(syncStorage, 'queryCache') },
      drafts: isEncryptedStorageOpen
        ? draftService
        : {
            removeAll: () => {
              markPendingStorageCleanup(syncStorage, 'drafts');
              // 이번 실행이 메모리에 들고 있던 초안도 로그아웃과 함께 버린다
              draftService.removeAll();
            },
          },
      heldTodoDeletions: todoDeletionSession,
      voiceNoteDigests: voiceNoteDigestSession,
      voiceNotes: voiceNoteStorageService,
      memoExport: memoExportService,
      deviceTimezone: { clear: () => removeStoredValue(syncStorage, deviceTimezoneStoredValue) },
      pendingRedemption: {
        clear: () => removeStoredValue(syncStorage, pendingRedemptionStoredValue),
      },
      pushDevice: pushRegistrationService,
      pushNotification,
      signOutEpoch,
      userDeviceData: new UserDeviceDataService({
        repositories: {
          'whats-new': whatsNewRepository,
          coachmark: coachmarkRepository,
          'push-permission-deferred': {
            clear: (userId) =>
              removeStoredValue(syncStorage, pushPermissionDeferredAtStoredValue, userId),
          },
          'push-notice-dismissed': {
            clear: (userId) =>
              removeStoredValue(syncStorage, pushNoticeDismissedAtStoredValue, userId),
          },
          'marketing-push-prompt': {
            clear: (userId) =>
              removeStoredValue(syncStorage, marketingPushPromptStoredValue, userId),
          },
          'upsell-dismissal': {
            clear: (userId) => removeStoredValue(syncStorage, upsellDismissalStoredValue, userId),
          },
          'store-review': storeReviewRepository,
          activation: {
            clear: (userId) =>
              removeStoredValue(syncStorage, activationProgressStoredValue, userId),
          },
          'invite-all-done-banner': {
            clear: (userId) => removeStoredValue(syncStorage, allDoneBannerStoredValue, userId),
          },
          'invite-paw-print-celebration': {
            clear: (userId) =>
              removeStoredValue(syncStorage, pawPrintCelebrationStoredValue, userId),
          },
          'cat-badge-celebration': {
            clear: (userId) =>
              removeStoredValue(syncStorage, catBadgeCelebrationStoredValue, userId),
          },
          'todo-import-feed-entry': {
            clear: (userId) =>
              removeStoredValue(syncStorage, todoImportFeedEntryStoredValue, userId),
          },
          'todo-carry-over': {
            clear: (userId) =>
              removeStoredValue(syncStorage, carryOverDismissedDateStoredValue, userId),
          },
          'memo-export-notice': {
            clear: (userId) => removeStoredValue(syncStorage, memoExportNoticeStoredValue, userId),
          },
          'feature-attribution': {
            clear: (userId) => clearFeatureAttributions(syncStorage, userId),
          },
        },
        logger,
      }),
      logger,
    }),
    sessionRevocationService,
    logOutDeviceService: new LogOutDeviceService({
      authApi,
      pushRegistrationService,
      heldTodoDeletions: todoDeletionSession,
      tokenStore,
      sessionRevocationService,
      sessionEpoch,
      logger,
    }),

    consentApi: new ConsentApi(authHttpClient),

    preferenceApi: new PreferenceApi(authHttpClient),

    userApi: new UserApi(authHttpClient),
    myPagePaneLayoutStore: createMyPagePaneLayoutStore(),

    entitlementApi: new EntitlementApi(authHttpClient),
    purchasesSession,
    subscriptionService: new SubscriptionService(purchasesSession, ports.purchases, logger),

    inquiryApi: new InquiryApi(authHttpClient),

    appVersionApi: new AppVersionApi(ports.jsonFetcher),

    appIconService: new AppIconService(ports.appIcon),

    todoApi,
    subTodoApi,
    todoDeletionSession,
    todoHighlightStore: createTodoHighlightStore(),

    todoCategoryApi: new TodoCategoryApi(authHttpClient),
    todoCategoryQueryCache: createTodoCategoryQueryCache(ports.queryClient),

    coachmarkRepository,

    storeReviewService: new StoreReviewService(
      storeReviewRepository,
      ports.appStoreReview,
      getNowInstant,
    ),

    voiceApi,
    quickVoiceDraftService: new QuickVoiceDraftService({
      storage: draftStorage,
      isStorageOpen: isEncryptedStorageOpen,
      now: getNowInstant,
    }),
    voiceNoteDigestSession,
    voiceNoteStorageService,
    voiceNoteDraftRepository,
    voiceRecordingRepository,

    todoCommentApi: new TodoCommentApi(authHttpClient),

    todoNudgeApi: new TodoNudgeApi(authHttpClient),

    moderationApi: new ModerationApi(authHttpClient),

    suggestionApi: new SuggestionApi(authHttpClient),

    achievementApi: new AchievementApi(authHttpClient),

    reportApi: new ReportApi(authHttpClient),

    // 기능 소개 캠페인 설정은 API envelope 없이 원문 JSON이다
    whatsNewCampaignApi: new WhatsNewCampaignApi(ports.jsonFetcher),
    whatsNewRepository,

    widgetSyncService: new WidgetSyncService(ports.widgetBridge),

    todoImportApi,
    todoImportUploadSession: new TodoImportUploadSession({
      todoImportApi,
      source: ports.todoImportSource,
      queryCache: createTodoImportQueryCache(ports.queryClient),
      storage: draftStorage,
      signOutEpoch,
      idGenerator: ports.idGenerator,
      logger,
      getTodayKey,
      random: Math.random,
    }),

    memoApi,
    memoExportService,

    weatherApi,
    weatherLocationService: new WeatherLocationService({
      gateway: ports.deviceLocation,
      weatherApi,
      storage: syncStorage,
      logger,
    }),

    notificationApi: new NotificationApi({ authHttpClient, publicHttpClient }),
    notificationBadgeService: new NotificationBadgeService({
      badge: pushNotification,
      logger,
    }),
    pushNotificationEntryStore: createPushNotificationEntryStore(),
    pushOnboardingGuardStore: createPushOnboardingGuardStore(),
    pushRegistrationService,

    friendApi: new FriendApi(authHttpClient),

    inviteApi,
    inviteService: new InviteService({
      inviteApi,
      pendingRedemptionService,
      installationId: ports.installationId,
      logger,
    }),
    pendingRedemptionService,
    inviteShareService: new InviteShareService({
      socialShare: ports.socialShare,
      systemShare: ports.systemShare,
      clipboard: ports.clipboard,
      logger,
    }),
    inviteLinkOpenedStore: ports.inviteLinkOpenedStore,

    activationService: new ActivationService(syncStorage),
  };
}
