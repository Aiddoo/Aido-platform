import type { AppLogger } from '@src/core/ports/app-logger';
import type { PushNotificationGateway } from '@src/core/ports/push-notification-gateway';
import type { SignOutEpoch } from '@src/core/session/sign-out-epoch';
import type { DraftService } from '@src/shared/draft/draft.service';
import { getErrorMessage } from '@src/shared/errors';

import { AUTH_LOG_EVENT } from '../constants/auth-log-events';
import type { UserDeviceDataService } from './user-device-data.service';

export interface SessionQueryCache {
  /** 진행 중 mutation이 끝나도 콜백이 돌지 않게 한다. 요청은 끊지 않는다 */
  abandonPendingMutations(): void;
  clear(): void;
  clearQueries(): void;
}

interface SessionPersistedQueryCache {
  clear(): void;
}

interface SessionCleanupServicePorts {
  queryCache: SessionQueryCache;
  persistedQueryCache: SessionPersistedQueryCache;
  drafts: Pick<DraftService, 'removeAll'>;
  /** 되돌릴 시간을 기다리던 할 일 삭제. 토큰이 없어 보내지 못한다. 위층 기능이라 조립하는 곳이 넘긴다 */
  heldTodoDeletions: { dispose(): void };
  /** 답을 기다리던 녹음 정리. 키는 녹음에 남는다. 위층 기능이라 조립하는 곳이 넘긴다 */
  voiceNoteDigests: { dispose(): void };
  /** 위층 기능이라 조립하는 곳이 넘긴다 */
  voiceNotes: { hasAny(accountId: string): boolean; removeAll(): void };
  /** 공유하려고 글로 풀어 쓴 메모 파일. 위층 기능이라 조립하는 곳이 넘긴다 */
  memoExport: { removeExportedFiles(): void };
  /** 위층 기능이라 조립하는 곳이 넘긴다 */
  deviceTimezone: { clear(): void };
  /** 계정 구분이 없는 키라 지우지 않으면 다음 계정이 앞사람의 초대를 받는다. 위층 기능이라 조립하는 곳이 넘긴다 */
  pendingRedemption: { clear(): void };
  userDeviceData: Pick<UserDeviceDataService, 'clearForUser'>;
  /** 위층 기능이라 조립하는 곳이 넘긴다 */
  pushDevice: { requestRelease(): void };
  /** 알림 payload에 받는 사람이 없어 지우지 않으면 다음 계정이 공용 기기에서 앞사람의 알림 문구를 본다 */
  pushNotification: Pick<PushNotificationGateway, 'dismissDelivered'>;
  /** 로그아웃·탈퇴만 올린다. 만료는 같은 사람이 돌아와 이어 쓰므로 늦은 저장을 막지 않는다 */
  signOutEpoch: Pick<SignOutEpoch, 'advance'>;
  logger: Pick<AppLogger, 'warn'>;
}

/** 한 단계가 실패해도 계속한다. 미인증 전환 커밋 전에 비우면 마운트된 인증 화면이 다시 요청해 401 루프를 돈다 */
export class SessionCleanupService {
  readonly #queryCache: SessionQueryCache;
  readonly #persistedQueryCache: SessionPersistedQueryCache;
  readonly #drafts: SessionCleanupServicePorts['drafts'];
  readonly #heldTodoDeletions: SessionCleanupServicePorts['heldTodoDeletions'];
  readonly #voiceNoteDigests: SessionCleanupServicePorts['voiceNoteDigests'];
  readonly #voiceNotes: SessionCleanupServicePorts['voiceNotes'];
  readonly #memoExport: SessionCleanupServicePorts['memoExport'];
  readonly #deviceTimezone: SessionCleanupServicePorts['deviceTimezone'];
  readonly #pendingRedemption: SessionCleanupServicePorts['pendingRedemption'];
  readonly #userDeviceData: SessionCleanupServicePorts['userDeviceData'];
  readonly #pushDevice: SessionCleanupServicePorts['pushDevice'];
  readonly #pushNotification: SessionCleanupServicePorts['pushNotification'];
  readonly #signOutEpoch: SessionCleanupServicePorts['signOutEpoch'];
  readonly #logger: SessionCleanupServicePorts['logger'];
  /** 서버가 지웠을 수 있는 탈퇴라 계정 id를 몰라도 남겨 세션이 끝날 때 지우고, 계정이 살아 있다는 증거가 오면 잊는다 */
  #pendingAccountDeletion: {
    accountId: string | null;
    status: 'requested' | 'unanswered';
  } | null = null;

  constructor({
    queryCache,
    persistedQueryCache,
    drafts,
    heldTodoDeletions,
    voiceNoteDigests,
    voiceNotes,
    memoExport,
    deviceTimezone,
    pendingRedemption,
    userDeviceData,
    pushDevice,
    pushNotification,
    signOutEpoch,
    logger,
  }: SessionCleanupServicePorts) {
    this.#queryCache = queryCache;
    this.#persistedQueryCache = persistedQueryCache;
    this.#drafts = drafts;
    this.#heldTodoDeletions = heldTodoDeletions;
    this.#voiceNoteDigests = voiceNoteDigests;
    this.#voiceNotes = voiceNotes;
    this.#memoExport = memoExport;
    this.#deviceTimezone = deviceTimezone;
    this.#pendingRedemption = pendingRedemption;
    this.#userDeviceData = userDeviceData;
    this.#pushDevice = pushDevice;
    this.#pushNotification = pushNotification;
    this.#signOutEpoch = signOutEpoch;
    this.#logger = logger;
  }

  /** 로그아웃·탈퇴가 이 휴대폰의 녹음을 지우게 되는가. 누르기 전에 알리는 데 쓴다 */
  willRemoveVoiceNotes = (accountId: string): boolean => this.#voiceNotes.hasAny(accountId);

  /** 로그아웃·탈퇴: 캐시와 이 계정의 기기 데이터를 모두 지운다. 탈퇴면 그 계정의 안내 기록도 지운다 */
  afterSignedOut = (): void => {
    // 지우기 전에 올려야 그 사이 늦게 온 초안·녹음 쓰기도 버린다
    this.#run('sign-out-epoch', () => this.#signOutEpoch.advance());
    this.afterSessionEnded();
    this.#run('drafts', () => this.#drafts.removeAll());
    this.#run('voice-notes', () => this.#voiceNotes.removeAll());
    this.#run('device-timezone', () => this.#deviceTimezone.clear());
    this.#run('pending-redemption', () => this.#pendingRedemption.clear());
    this.#dismissDeliveredNotifications();
    const deletedAccountId = this.#pendingAccountDeletion?.accountId ?? null;
    this.#pendingAccountDeletion = null;
    if (deletedAccountId != null) {
      this.#run('user-device-data', () => this.#userDeviceData.clearForUser(deletedAccountId));
    }
  };

  /** 응답이 없어도 서버는 지웠을 수 있어 세션이 끝나면 로그아웃처럼 지운다. 안내 기록은 계정 id가 있어야 지울 수 있다 */
  beforeAccountDeletion = (accountId: string | null): void => {
    if (accountId == null) {
      this.#logger.warn(AUTH_LOG_EVENT.ACCOUNT_DELETION_OWNER_UNKNOWN);
    }
    this.#pendingAccountDeletion = { accountId, status: 'requested' };
  };

  /** 서버가 탈퇴를 거절했거나 요청이 기기를 떠나지 못했다(오프라인). 계정이 남아 같은 사람이 이어 쓰므로 세션 만료는 초안을 남긴다 */
  afterAccountDeletionRejected = (): void => {
    this.#pendingAccountDeletion = null;
  };

  /** 요청이 서버에 닿았을 수 있는데 응답을 받지 못했다(시간 초과, 보낸 뒤 끊김) */
  afterAccountDeletionUnanswered = (): void => {
    if (this.#pendingAccountDeletion != null) {
      this.#pendingAccountDeletion = { ...this.#pendingAccountDeletion, status: 'unanswered' };
    }
  };

  /** 인증 요청이 성공했다. 응답을 기다리는 동안 온 성공은 탈퇴 전의 계정일 수 있어 응답 없이 끝난 뒤의 것만 본다 */
  afterSessionConfirmed = (): void => {
    if (this.#pendingAccountDeletion?.status === 'unanswered') {
      this.#pendingAccountDeletion = null;
    }
  };

  /** 세션 만료: 서버에 로그아웃을 알리지 못했으므로 이 기기의 푸시 등록도 푼다 */
  afterSessionExpired = (): void => {
    if (this.#pendingAccountDeletion == null) {
      this.afterSessionEnded();
    } else {
      this.afterSignedOut();
    }
    this.#run('push-device-release', () => this.#pushDevice.requestRelease());
    // 만료 뒤에는 다른 계정이 로그인할 수 있다
    this.#dismissDeliveredNotifications();
  };

  /** 세션 만료·미인증 부팅: 캐시만 지운다. 같은 사람이 돌아오면 초안을 이어 쓴다 */
  afterSessionEnded = (): void => {
    this.#run('held-todo-deletions', () => this.#heldTodoDeletions.dispose());
    this.#run('voice-note-digests', () => this.#voiceNoteDigests.dispose());
    this.#run('pending-mutations', () => this.#queryCache.abandonPendingMutations());
    this.#run('query-cache', () => this.#queryCache.clear());
    this.#run('persisted-query-cache', () => this.#persistedQueryCache.clear());
    this.#run('memo-export', () => this.#memoExport.removeExportedFiles());
  };

  /** 마운트된 채 다시 그려진 관찰자가 비운 콜백을 복구해 정리 뒤 캐시를 채울 수 있어 로그인 직전에 다시 비운다 */
  beforeSignIn = (): void => {
    // 다시 로그인하는 계정은 지운 계정이 아니다
    this.#pendingAccountDeletion = null;
    this.#run('sign-in-queries', () => this.#queryCache.clearQueries());
  };

  #dismissDeliveredNotifications = (): void => {
    const step = 'delivered-notifications';
    this.#run(step, () => {
      this.#pushNotification
        .dismissDelivered()
        .catch((error: unknown) => this.#warnStepFailed(step, error));
    });
  };

  #run = (step: string, cleanup: () => void): void => {
    try {
      cleanup();
    } catch (error) {
      this.#warnStepFailed(step, error);
    }
  };

  #warnStepFailed = (step: string, error: unknown): void => {
    this.#logger.warn(AUTH_LOG_EVENT.SESSION_CLEANUP_STEP_FAILED, {
      step,
      error: getErrorMessage(error),
    });
  };
}
