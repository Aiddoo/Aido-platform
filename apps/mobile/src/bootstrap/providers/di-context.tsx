import type { AppStoreListingGateway } from '@src/core/ports/app-store-listing-gateway';
import type { IdGenerator } from '@src/core/ports/id-generator';
import type { NativeApplicationMetadataGateway } from '@src/core/ports/native-application-metadata-gateway';
import type { NetworkStatusGateway } from '@src/core/ports/network-status-gateway';
import type { PushNotificationGateway } from '@src/core/ports/push-notification-gateway';
import type { ScreenOrientationGateway } from '@src/core/ports/screen-orientation-gateway';
import type { SocialAuthGateway } from '@src/core/ports/social-auth-gateway';
import type { SpeechRecognizer } from '@src/core/ports/speech-recognizer';
import type { TodoImportSource } from '@src/core/ports/todo-import-source';
import type { TokenStore } from '@src/core/ports/token-store';
import type { ViewCaptureGateway } from '@src/core/ports/view-capture-gateway';
import type { SessionEpoch } from '@src/core/session/session-epoch';
import type { SignOutEpoch } from '@src/core/session/sign-out-epoch';
import type { AppVersionApi } from '@src/features/app-config/app-version/apis/app-version.api';
import type { WhatsNewCampaignApi } from '@src/features/app-config/whats-new/apis/whats-new-campaign.api';
import type { WhatsNewRepository } from '@src/features/app-config/whats-new/repositories/whats-new.repository';
import type { SuggestionApi } from '@src/features/assistant/suggestion/apis/suggestion.api';
import type { EntitlementApi } from '@src/features/billing/subscription/apis/entitlement.api';
import type { PurchasesSession } from '@src/features/billing/subscription/services/purchases.session';
import type { SubscriptionService } from '@src/features/billing/subscription/services/subscription.service';
import type { ActivationService } from '@src/features/device/activation/services/activation.service';
import type { AppIconService } from '@src/features/device/app-icon/services/app-icon.service';
import type { CoachmarkRepository } from '@src/features/device/coachmark/repositories/coachmark.repository';
import type { StoreReviewService } from '@src/features/device/store-review/services/store-review.service';
import type { WidgetNavigationRepository } from '@src/features/device/widget/repositories/widget-navigation.repository';
import type { WidgetSyncService } from '@src/features/device/widget/services/widget-sync.service';
import type { TodoCommentApi } from '@src/features/engagement/comment/apis/todo-comment.api';
import type { AuthApi } from '@src/features/identity/auth/apis/auth.api';
import type { LogOutDeviceService } from '@src/features/identity/auth/services/log-out-device.service';
import type { SessionCleanupService } from '@src/features/identity/auth/services/session-cleanup.service';
import type { SessionRevocationService } from '@src/features/identity/auth/services/session-revocation.service';
import type { SignInService } from '@src/features/identity/auth/services/sign-in.service';
import type { AuthSessionStore } from '@src/features/identity/auth/stores/auth-session.store';
import type { LoginEmailHandoffStore } from '@src/features/identity/auth/stores/login-email-handoff.store';
import type { ConsentApi } from '@src/features/identity/consent/apis/consent.api';
import type { PreferenceApi } from '@src/features/identity/preference/apis/preference.api';
import type { UserApi } from '@src/features/identity/user/apis/user.api';
import type { MyPagePaneLayoutStore } from '@src/features/identity/user/stores/my-page-pane-layout.store';
import type { AchievementApi } from '@src/features/insights/achievement/apis/achievement.api';
import type { ReportApi } from '@src/features/insights/report/apis/report.api';
import type { MemoApi } from '@src/features/notes/memo/apis/memo.api';
import type { MemoExportService } from '@src/features/notes/memo/services/memo-export.service';
import type { NotificationApi } from '@src/features/notification/apis/notification.api';
import type { NotificationBadgeService } from '@src/features/notification/services/notification-badge.service';
import type { PushRegistrationService } from '@src/features/notification/services/push-registration.service';
import type { PushNotificationEntryStore } from '@src/features/notification/stores/push-notification-entry.store';
import type { PushOnboardingGuardStore } from '@src/features/notification/stores/push-onboarding-guard.store';
import type { TodoCategoryApi } from '@src/features/planning/category/apis/todo-category.api';
import type { TodoImportApi } from '@src/features/planning/todo-import/apis/todo-import.api';
import type { TodoImportUploadSession } from '@src/features/planning/todo-import/services/todo-import-upload.session';
import type { SubTodoApi } from '@src/features/planning/todo/apis/sub-todo.api';
import type { TodoApi } from '@src/features/planning/todo/apis/todo.api';
import type { TodoDeletionSession } from '@src/features/planning/todo/services/todo-deletion.session';
import type { TodoHighlightStore } from '@src/features/planning/todo/stores/todo-highlight.store';
import type { FriendApi } from '@src/features/social/friend/apis/friend.api';
import type { InviteApi } from '@src/features/social/invite/apis/invite.api';
import type { InviteShareService } from '@src/features/social/invite/services/invite-share.service';
import type { InviteService } from '@src/features/social/invite/services/invite.service';
import type { PendingRedemptionService } from '@src/features/social/invite/services/pending-redemption.service';
import type { InviteLinkOpenedStore } from '@src/features/social/invite/stores/invite-link-opened.store';
import type { ModerationApi } from '@src/features/social/moderation/apis/moderation.api';
import type { TodoNudgeApi } from '@src/features/social/nudge/apis/todo-nudge.api';
import type { InquiryApi } from '@src/features/support/inquiry/apis/inquiry.api';
import type { VoiceApi } from '@src/features/voice/apis/voice.api';
import type { VoiceNoteDraftRepository } from '@src/features/voice/repositories/voice-note-draft.repository';
import type { VoiceRecordingRepository } from '@src/features/voice/repositories/voice-recording.repository';
import type { QuickVoiceDraftService } from '@src/features/voice/services/quick-voice-draft.service';
import type { VoiceNoteDigestSession } from '@src/features/voice/services/voice-note-digest.session';
import type { VoiceNoteStorageService } from '@src/features/voice/services/voice-note-storage.service';
import type { WeatherApi } from '@src/features/weather/apis/weather.api';
import type { WeatherLocationService } from '@src/features/weather/services/weather-location.service';
import { SharedDIContext, type SharedDependencies } from '@src/shared/di/shared-di-context';
import { createContext, type PropsWithChildren, use } from 'react';

import type { QueryCacheStorage } from '../query/query-cache-persistence';

/** 화면이 `use{X}`로 꺼내는 것만 두고, 순서는 `createAppContainer`의 반환·아래 훅과 같다 */
export interface DIContainer extends SharedDependencies {
  todoImportSource: TodoImportSource;
  applicationMetadata: NativeApplicationMetadataGateway;
  socialAuth: SocialAuthGateway;
  appStoreListing: AppStoreListingGateway;
  networkStatus: NetworkStatusGateway;
  viewCapture: ViewCaptureGateway;
  screenOrientation: ScreenOrientationGateway;
  idGenerator: IdGenerator;
  speechRecognizer: SpeechRecognizer;
  pushNotification: PushNotificationGateway;
  /** 토큰 키를 아는 유일한 곳 */
  tokenStore: TokenStore;
  /** 토큰이 지워질 때마다 올라가는 세션 세대 */
  sessionEpoch: SessionEpoch;
  /** 로그아웃·탈퇴 때만 오르는 세대(세션 만료는 오르지 않는다) */
  signOutEpoch: SignOutEpoch;
  /** 오프라인 조회 캐시(사용자 범위 로컬 상태) */
  queryCacheStorage: QueryCacheStorage;

  authApi: AuthApi;
  authSessionStore: AuthSessionStore;
  loginEmailHandoffStore: LoginEmailHandoffStore;
  signInService: SignInService;
  sessionCleanupService: SessionCleanupService;
  /** 오프라인 로그아웃 뒤 온라인이 되면 서버 세션과 푸시 기기를 푼다 */
  sessionRevocationService: SessionRevocationService;
  logOutDeviceService: LogOutDeviceService;

  consentApi: ConsentApi;

  preferenceApi: PreferenceApi;

  userApi: UserApi;
  /** 마이 메뉴 칸의 스크롤 위치(칸이 화면마다 다시 그려져도 이어진다) */
  myPagePaneLayoutStore: MyPagePaneLayoutStore;

  entitlementApi: EntitlementApi;
  purchasesSession: PurchasesSession;
  subscriptionService: SubscriptionService;

  inquiryApi: InquiryApi;

  appVersionApi: AppVersionApi;

  appIconService: AppIconService;

  todoApi: TodoApi;
  subTodoApi: SubTodoApi;
  todoDeletionSession: TodoDeletionSession;
  todoHighlightStore: TodoHighlightStore;

  todoCategoryApi: TodoCategoryApi;

  /** 시작·세션 정리만 쓴다. 화면은 저장 값(`coachmarkCompletedAtStoredValue`)을 읽어 훅을 두지 않는다 */
  coachmarkRepository: CoachmarkRepository;

  storeReviewService: StoreReviewService;

  voiceApi: VoiceApi;
  quickVoiceDraftService: QuickVoiceDraftService;
  voiceNoteDigestSession: VoiceNoteDigestSession;
  voiceNoteStorageService: VoiceNoteStorageService;
  voiceNoteDraftRepository: VoiceNoteDraftRepository;
  voiceRecordingRepository: VoiceRecordingRepository;

  todoCommentApi: TodoCommentApi;

  todoNudgeApi: TodoNudgeApi;

  moderationApi: ModerationApi;

  suggestionApi: SuggestionApi;

  achievementApi: AchievementApi;

  reportApi: ReportApi;

  whatsNewCampaignApi: WhatsNewCampaignApi;
  whatsNewRepository: WhatsNewRepository;

  widgetSyncService: WidgetSyncService;
  widgetNavigationRepository: WidgetNavigationRepository;

  todoImportApi: TodoImportApi;
  /** 화면을 떠나도 업로드를 이어 가도록 컨테이너에 하나다 */
  todoImportUploadSession: TodoImportUploadSession;

  memoApi: MemoApi;
  memoExportService: MemoExportService;

  weatherApi: WeatherApi;
  weatherLocationService: WeatherLocationService;

  notificationApi: NotificationApi;
  notificationBadgeService: NotificationBadgeService;
  pushNotificationEntryStore: PushNotificationEntryStore;
  /** 앱 화면 묶음이 그린 알림 화면 guard 값 */
  pushOnboardingGuardStore: PushOnboardingGuardStore;
  pushRegistrationService: PushRegistrationService;

  friendApi: FriendApi;

  inviteApi: InviteApi;
  inviteService: InviteService;
  pendingRedemptionService: PendingRedemptionService;
  inviteShareService: InviteShareService;
  /** 같은 초대 링크 열림을 한 번만 센다 */
  inviteLinkOpenedStore: InviteLinkOpenedStore;

  activationService: ActivationService;
}

/** 테스트의 Skia mock이 Canvas 안을 DI 없이 그리려고 값을 비운다. 앱은 `StaticDIProvider`로만 채운다 */
export const DIContext = createContext<DIContainer | null>(null);

interface StaticDIProviderProps extends PropsWithChildren {
  container: DIContainer;
}

export function StaticDIProvider({ container, children }: StaticDIProviderProps) {
  return (
    <DIContext value={container}>
      <SharedDIContext value={container}>{children}</SharedDIContext>
    </DIContext>
  );
}

export {
  useAnalytics,
  useAppLifecycle,
  useDeviceTraits,
  useDraftService,
  useErrorReporter,
  useExternalLink,
  useFeatureAttribution,
  useHaptics,
  useIncomingLink,
  useLogger,
  useSystemShare,
} from '@src/shared/di/shared-di-context';

function useDI(): DIContainer {
  const context = use(DIContext);

  if (context == null) {
    throw new Error('useDI must be used within DIProvider');
  }

  return context;
}

export function useTodoImportSource() {
  return useDI().todoImportSource;
}
export function useApplicationMetadata() {
  return useDI().applicationMetadata;
}
export function useSocialAuth() {
  return useDI().socialAuth;
}
export function useAppStoreListing() {
  return useDI().appStoreListing;
}
export function useNetworkStatus() {
  return useDI().networkStatus;
}
export function useViewCapture() {
  return useDI().viewCapture;
}
export function useScreenOrientation() {
  return useDI().screenOrientation;
}
export function useIdGenerator() {
  return useDI().idGenerator;
}
export function useSpeechRecognizer() {
  return useDI().speechRecognizer;
}
export function usePushNotification() {
  return useDI().pushNotification;
}
export function useTokenStore() {
  return useDI().tokenStore;
}
export function useSessionEpoch() {
  return useDI().sessionEpoch;
}
export function useSignOutEpoch() {
  return useDI().signOutEpoch;
}
export function useQueryCacheStorage() {
  return useDI().queryCacheStorage;
}

export function useAuthApi() {
  return useDI().authApi;
}
export function useAuthSessionStore() {
  return useDI().authSessionStore;
}
export function useLoginEmailHandoffStore() {
  return useDI().loginEmailHandoffStore;
}
export function useSignInService() {
  return useDI().signInService;
}
export function useSessionCleanupService() {
  return useDI().sessionCleanupService;
}
export function useSessionRevocationService() {
  return useDI().sessionRevocationService;
}
export function useLogOutDeviceService() {
  return useDI().logOutDeviceService;
}

export function useConsentApi() {
  return useDI().consentApi;
}

export function usePreferenceApi() {
  return useDI().preferenceApi;
}

export function useUserApi() {
  return useDI().userApi;
}
export function useMyPagePaneLayoutStore() {
  return useDI().myPagePaneLayoutStore;
}

export function useEntitlementApi() {
  return useDI().entitlementApi;
}
export function usePurchasesSession() {
  return useDI().purchasesSession;
}
export function useSubscriptionService() {
  return useDI().subscriptionService;
}

export function useInquiryApi() {
  return useDI().inquiryApi;
}

export function useAppVersionApi() {
  return useDI().appVersionApi;
}

export function useAppIconService() {
  return useDI().appIconService;
}

export function useTodoApi() {
  return useDI().todoApi;
}
export function useSubTodoApi() {
  return useDI().subTodoApi;
}
export function useTodoDeletionSession() {
  return useDI().todoDeletionSession;
}
export function useTodoHighlightStore() {
  return useDI().todoHighlightStore;
}

export function useTodoCategoryApi() {
  return useDI().todoCategoryApi;
}

export function useStoreReviewService() {
  return useDI().storeReviewService;
}

export function useVoiceApi() {
  return useDI().voiceApi;
}
export function useQuickVoiceDraftService() {
  return useDI().quickVoiceDraftService;
}
export function useVoiceNoteDigestSession() {
  return useDI().voiceNoteDigestSession;
}
export function useVoiceNoteStorageService() {
  return useDI().voiceNoteStorageService;
}
export function useVoiceNoteDraftRepository() {
  return useDI().voiceNoteDraftRepository;
}
export function useVoiceRecordingRepository() {
  return useDI().voiceRecordingRepository;
}

export function useTodoCommentApi() {
  return useDI().todoCommentApi;
}

export function useTodoNudgeApi() {
  return useDI().todoNudgeApi;
}

export function useModerationApi() {
  return useDI().moderationApi;
}

export function useSuggestionApi() {
  return useDI().suggestionApi;
}

export function useAchievementApi() {
  return useDI().achievementApi;
}

export function useReportApi() {
  return useDI().reportApi;
}

export function useWhatsNewCampaignApi() {
  return useDI().whatsNewCampaignApi;
}
export function useWhatsNewRepository() {
  return useDI().whatsNewRepository;
}

export function useWidgetSyncService() {
  return useDI().widgetSyncService;
}
export function useWidgetNavigationRepository() {
  return useDI().widgetNavigationRepository;
}

export function useTodoImportApi() {
  return useDI().todoImportApi;
}
export function useTodoImportUploadSession() {
  return useDI().todoImportUploadSession;
}

export function useMemoApi() {
  return useDI().memoApi;
}
export function useMemoExportService() {
  return useDI().memoExportService;
}

export function useWeatherApi() {
  return useDI().weatherApi;
}
export function useWeatherLocationService() {
  return useDI().weatherLocationService;
}

export function useNotificationApi() {
  return useDI().notificationApi;
}
export function useNotificationBadgeService() {
  return useDI().notificationBadgeService;
}
export function usePushNotificationEntryStore() {
  return useDI().pushNotificationEntryStore;
}
export function usePushOnboardingGuardStore() {
  return useDI().pushOnboardingGuardStore;
}
export function usePushRegistrationService() {
  return useDI().pushRegistrationService;
}

export function useFriendApi() {
  return useDI().friendApi;
}

export function useInviteApi() {
  return useDI().inviteApi;
}

export function useInviteService() {
  return useDI().inviteService;
}
export function usePendingRedemptionService() {
  return useDI().pendingRedemptionService;
}
export function useInviteShareService() {
  return useDI().inviteShareService;
}
export function useInviteLinkOpenedStore() {
  return useDI().inviteLinkOpenedStore;
}

export function useActivationService() {
  return useDI().activationService;
}
