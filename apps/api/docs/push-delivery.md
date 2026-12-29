# 푸시 발송·기기·큐

푸시 delivery/receipt 장애, 기기·토큰 등록, 푸시 큐와 작업 key, 관리자 브로드캐스트 캠페인을 확인할 때 읽는다. 발송 정책·일정·알림 종류는 [푸시 알림](push-notifications.md), 우선순위·지표 설계는 [알림 발송 설계](notifications.md)에 있다. 코드는 `src/modules/notification/push-devices`·`push-dispatches`와 `src/modules/operations/broadcast-campaigns`다.

## Delivery·receipt

알림 기록, `PushDispatch`와 outbox, 외부 공급자 발송은 분리된다. 알림을 만드는 모든 경로(소셜·리마인더·리텐션·관리자 브로드캐스트)는 같은 transaction에서 `Notification`·`PushDispatch`·`PushDispatchOutbox`를 쓰고, commit 뒤 `push-delivery.v1` 작업이 발송한다. worker는 publication generation·job ID·delivery attempt fence로 claim/finalize/retry를 제한한다. stale worker가 새 generation을 끝내지 못하게 하는 내부 원자성은 외부 푸시 exactly-once와 다르다.

공급자 경계는 채널 Strategy다. 채널 하나가 `PushChannelPort`(`channel`·`timing`·`sendBatch`·`readReceipts`) 구현 하나이고(지금 `ExpoPushChannelAdapter`), `PushChannelRegistryPort.forChannel(channel)`(Map 구현 `PushChannelRegistryAdapter`)이 고른다. 채널 이름은 서버 어휘 `PUSH_CHANNELS`(`notification/shared/domain/push-channel.constants.ts`, 지금 `["EXPO"]`)다. 앱은 채널을 모르므로 `@aido/api/vocabulary`에 두지 않는다. 토큰은 `PushToken.provider`(기본값 `'EXPO'`)로 채널이 정해지고, `SendPushMessagesUseCase`가 메시지를 채널마다 나눠 보낸 뒤 결과를 입력 순서로 모은다. 레지스트리는 어휘의 채널 하나라도 구현이 없으면 부팅에서 실패한다. 새 채널(FCM·Web Push)은 어휘 값 + 어댑터 + 레지스트리 생성자 한 줄이고, 발송 판단·기록·receipt UseCase는 바뀌지 않는다. 등록 API v1은 Expo 토큰 정규식으로 받고 v1 보고는 늘 `EXPO`다. 다른 채널 토큰은 새 계약 필드로 받는다. 공급자 오류 코드는 어댑터 안에서 `PushFailureKind`로 바꾼다.

| PushFailureKind        | Expo 원본                                                  | 처리                                                    |
| ---------------------- | ---------------------------------------------------------- | ------------------------------------------------------- |
| `DEVICE_UNREGISTERED`  | `DeviceNotRegistered`                                      | 발송 당시 토큰이 그대로면 비활성화                      |
| `INVALID_TOKEN`        | SDK 토큰 형식 검사 실패                                    | 비활성화                                                |
| `PAYLOAD_TOO_LARGE`    | `MessageTooBig`, 4096 byte 초과                            | 실패 기록, 토큰 유지                                    |
| `RATE_LIMITED`         | `MessageRateExceeded`                                      | 그 메시지만 1·2·4초 backoff 뒤 재전송, 남으면 실패 기록 |
| `PROVIDER_REJECTED`    | `InvalidCredentials`, `DeveloperError`, `MismatchSenderId` | 실패 기록                                               |
| `PROVIDER_UNAVAILABLE` | `ExpoError`, `ProviderError`                               | 실패 기록                                               |
| `RECEIPT_EXPIRED`      | receipt 보관 기간(약 24시간) 안에 결과 없음                | `UNKNOWN`으로 닫음                                      |
| `UNKNOWN`              | 그 밖의 코드                                               | 실패 기록                                               |

`PushDeliveryAttempt.failureKind`가 판단 기준이고 `errorCode`·`errorMessage`는 공급자 원본 진단 기록이다. 코드의 `providerTicketId`는 DB 칼럼 `expoTicketId`에 저장한다(운영 데이터를 옮기지 않으려고 칼럼 이름은 바꾸지 않는다).

[Expo 프로젝트 한도](https://docs.expo.dev/push-notifications/faq/)는 초당 600건이다. `EXPO_PUSH_CHANNEL_CONFIG`의 한 청크는 SDK 상한 100건이다. 채널 인스턴스의 `p-throttle`이 청크의 기기 수를 합산해 직전 1초에 최대 500건까지 SDK에 넘긴다. 기기별 한도 오류로 다시 보낼 때도 같은 제한을 거친다. SDK 내부의 HTTP 429 재시도는 별도다. 발송과 receipt 조회를 합쳐 실제 SDK 호출은 최대 6개다. 호출자가 30초 뒤 기다리기를 멈춰도 SDK가 끝나야 자리가 난다. 가득 차면 새 호출은 보내지 않고 재시도로 넘긴다. 한 프로젝트를 쓰는 발송 프로세스가 늘어나면 각 프로세스의 합계가 500건 이하가 되도록 예산을 나누거나 공유 제한기를 둔다.

보관 시간·우선순위: 메시지마다 Expo `ttl`(초)과 `priority`를 싣는다. 기기가 꺼져 있으면 FCM·APNs가 `ttl`까지만 보관하고 버리므로 늦게 켠 태블릿에 지난 알림이 쌓이지 않는다. 메시지 단위 값이라 등록 토큰에는 영향이 없다. `ttl`은 발송 판단(단건 `EvaluatePushDeliveryEligibilityUseCase`·배치 `EvaluateBatchPushDeliverySettingsUseCase`가 함께 쓰는 `decidePushExpiry`)이 받는 사람 저장 시간대로 `resolvePushExpiry`(`push-delivery-options.domain-service.ts`) 하나에서 정한다. 아래 종류 기본값에서 시작해 더 이른 끝으로 줄인다.

| 묶음          | `ttl`  | 알림                                                                                                                                  | 이유                                                                                                |
| ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| REMINDER      | 1시간  | `TODO_REMINDER`                                                                                                                       | 할 일 시작까지(최소 60초)만. 10분 전 알림은 10분, 다시 알림은 울릴 시각 + 15분까지다                |
| BRIEFING      | 2시간  | `MORNING_REMINDER`, `EVENING_REMINDER`, `WEATHER_MORNING`, `WEATHER_EVENING`                                                          | 몇 시간 지나면 그날 계획에 쓸모없음                                                                 |
| TODAY_ONLY    | 3시간  | `LUNCH_NUDGE`, `STREAK_AT_RISK`, `SOCIAL_DIGEST`, `DAILY_COMPLETE`, `FRIEND_COMPLETED`                                                | 받는 사람 자정까지만. 자정이 없는 서머타임 날은 그날 첫 순간까지. 1분 미만이면 야간 사유로 건너뛴다 |
| SOCIAL        | 12시간 | `FOLLOW_NEW`, `FOLLOW_ACCEPTED`, `NUDGE_RECEIVED`, `NUDGE_REPLIED`, `NUDGE_THANKED`, `CHEER_RECEIVED`, `TODO_SHARED`, `INVITE_JOINED` | 반나절 늦어도 읽을 만함, 그 뒤는 알림함                                                             |
| INFORMATIONAL | 24시간 | 그 밖(`WINBACK`, `AI_SUGGESTION`, `NUDGE_SUGGEST`, `INVITE_*`, 리포트, 공지·관리자 발송, `PREMIUM_*`)                                 | 하루 안에 닿으면 되고 그 뒤는 알림함                                                                |

- 야간 전 만료: 광고성(`ENGAGEMENT` 목적·광고성 종류)과, `nightPushEnabled=false`인 사람에게 가는 야간 예외 아닌 알림은 받는 사람 다음 21:00까지만 보관한다. 20:15 스트릭 위기는 3시간이 아니라 45분이다. 21:00까지 1분 미만이면 보관 시간이 0에 가까워 꺼진 기기에 닿지 못하므로 그날만 알림의 자정 규칙처럼 보내지 않고 야간과 같은 사유(`MARKETING_QUIET_HOURS`·`NIGHT_PUSH_DISABLED`)로 건너뛴다. 그 전에는 남은 시간만큼 보관해 보낸다.
- 할 일 시작은 알림을 만들 때 처리기가 본 할 일 순간(`metadata.startsAt`)이다. 시간대를 옮긴 직후 할 일 재계산(`todo-timezone-rebase`) 전에도 실제 시작에서 끝난다. `startsAt`이 없는 행은 회차(`reminderOccurrenceKey`, 날짜 + 벽시계)와 받는 사람 시간대로 만든다. 회차가 없는 반복 멈춤 안내는 1시간이다.
- 다시 알림(`metadata.stage = "snooze"`, `SNOOZED_TODO_REMINDER_STAGE`)은 할 일 시작 뒤에 울리는 것이 정상이고 회차 칸이 누른 알림 id라 회차로 읽지 않는다. 처리기가 보내 주는 늦음 한도와 같이 울릴 시각(`metadata.remindAt`) + 15분(`REMINDER_LATE_LIMIT_MINUTES`)까지, 최소 60초·최대 1시간 보관한다(`todoReminderPushEndsAt`).
- 광고성이 아닌 관리자 강제 발송은 수신 설정을 따르지 않아 야간 전 만료도 걸지 않는다.

`priority`는 모두 `high`다. `normal`은 Android Doze에서 몇 시간 늦어져 광고성 알림이 야간에 닿을 수 있다. Android 채널은 출시 앱이 만든 `default` 하나뿐이라 모든 알림을 `default`로 보낸다.

receipt 확인은 5분마다 돈다(Expo 권장대로 수락 15분 뒤부터 묻는다). 채널의 대기·보관 시간과 전송 여유는 어댑터가 `PushChannelPort.timing`(`EXPO_PUSH_CHANNEL_CONFIG.timing`)으로 주고 도메인·UseCase는 공급자 이름 없이 이 값을 쓴다. 확인은 채널마다 그 채널 토큰으로 보낸 ticket만 고른다(`PushDeliveryAttempt.pushTokenId` → `PushToken.provider`, 토큰을 지우면 시도 기록도 FK cascade로 지워진다). 토큰의 지금 `provider`로 고르므로 한 기기 토큰의 채널이 바뀌면 남은 ticket을 새 채널에 묻게 된다. 기기마다 채널이 달라지는 채널을 더할 때는 보낸 채널을 `PushDeliveryAttempt`에 저장하고 그 칸으로 고른다. receipt 모델은 Expo의 늦은 receipt를 전제하지 않는다. 전송 응답이 곧 결과인 채널은 `readyAfterMs` 0으로 두고 `readReceipts`가 그 결과를 바로 돌려준다. 처리 lease는 채널 가운데 가장 긴 전송 여유를 더한다. 한 실행은 45초 예산 안에서 900건씩 남은 ticket이 없을 때까지 이어서 확인한다. 대상은 수락 뒤 15분~24시간이고 아직 확인하지 않았거나 마지막 확인이 15분 지난 `TICKET_ACCEPTED`이며, 확인 시각이 오래된 순서다. 결과가 아직 없는 ticket은 확인 시각만 남겨 뒤로 보낸다. 24시간이 지나도 결과가 없으면 `UNKNOWN`·`RECEIPT_EXPIRED`로 닫는다.

receipt 갱신은 `TICKET_ACCEPTED`에만 원자적으로 적용한다. 이미 DELIVERED/FAILED인 ticket의 중복 응답은 되돌리지 않는다. 토큰을 끄는 실패는 저장된 발송 token SHA256과 현재 token이 같을 때만 비활성화 대상으로 반환한다. receipt 상태와 token 비활성화는 한 UoW에서 처리하고 실패 시 함께 rollback한다([ReconcilePushReceipts](../src/modules/notification/push-dispatches/application/use-cases/reconcile-push-receipts.use-case.ts)). commit 뒤 사용자별 token cache 무효화는 allSettled로 실패를 격리해 기록한다.

보관 기간: 매일 03:50 KST `notification.history-purge.v1`이 오래된 기록을 지운다. 문장마다 500행, 한 실행 2분 예산이고 남은 행은 다음 날 이어 지운다. 지우는 순서는 한도 예약 → 끝난 발송 → 알림이고 기기 결과·outbox·한도 예약은 발송·알림의 FK cascade로 함께 지워진다. 안 읽은 알림을 지운 묶음은 커밋 뒤 그 사람의 미읽음 수 캐시를 비운다.

| 기록                                                      | 보관                                                          | 예외와 이유                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Notification`                                            | 만든 지 180일(사용자가 보는 알림함)                           | 마일스톤(`WEEKLY_ACHIEVEMENT` + `metadata.milestone`)은 남긴다. 한 번뿐인 마일스톤을 다시 보내지 않는 근거(`hasMilestoneNotification`)라서다                                                                                                                                                                                                                                                   |
| `PushDispatch`·`PushDeliveryAttempt`·`PushDispatchOutbox` | 끝난 상태(`SENT`·`SKIPPED`·`FAILED`·`HOLDOUT`)로 바뀐 지 30일 | 관리자 캠페인 발송(`campaignKey`가 `admin-broadcast:`로 시작)은 30일 정리에서 빼고 알림과 함께 180일에 지운다. 관리자 캠페인 조회(`dispatches`·`deliveries`)가 이 행을 센다. 30일 정리는 이 발송을 뺀 부분 인덱스(`PushDispatch_status_scheduledAt_outside_broadcast_idx`)만 읽어 남긴 발송을 매일 다시 훑지 않는다. `campaignKey` 없이 보낸 공지 발송은 캠페인 조회가 세지 않아 30일에 지운다 |
| `PushRateLimitReservation`                                | 예약 뒤 48시간(`ENGAGEMENT.RETENTION_MS`)                     | 한도 판단은 최근 1시간과 현지 오늘(최대 25시간)만 읽는다                                                                                                                                                                                                                                                                                                                                       |

남는 한계:

- 보호는 이미 저장된 발송 당시 fingerprint와 현재 token 비교에 적용된다. network send 도중 token 회전으로 기존 token 문자열 lookup이 실패하면 attempt가 생략될 수 있다.
- 같은 token을 다시 등록하는 ABA 등록 세대는 SHA256만으로 구별하지 못한다.
- 청크 일부만 응답하면 확인한 티켓과 거절을 먼저 커밋한다. 같은 발송을 재시도할 때 수신 설정을 다시 확인하고 결과가 없는 기기에만 보낸다. 수락한 티켓은 계속 추적하고 뒤에 남은 기기가 거절돼도 앞선 수락을 보존한다.
- 공급자가 응답하기 전에 연결이 끊기거나 응답을 저장하기 전에 작업이 중단되면 중복 전달될 수 있다. 원문·토큰·자격 증명은 로그에 남기지 않는다.
- receipt는 외부 provider handoff 결과다. 기기 알림 표시·사용자 열람·운영 exactly-once를 보장하지 않는다.

## 기기와 토큰

앱은 기기마다 알림 권한과 Expo 토큰을 서버에 보고한다. 서버는 권한을 해석해 도달 가능 여부와 건너뜀 사유를 정하고, 앱은 OS 권한과 토큰을 읽어 보고만 한다.

| 책임   | 서버                                                                                                                              | 앱                                                                                                                         |
| ------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 권한   | 보고된 `PushPermission`(`GRANTED`·`PROVISIONAL`·`DENIED`·`NOT_DETERMINED`)을 저장한다. `PROVISIONAL`도 발송한다                   | OS 권한을 읽어 로그인 직후·앱 복귀·토큰 변경·언어 변경 때 보고한다                                                         |
| 플랫폼 | `deviceId` 접두어 `ios_`·`android_`로 정한다(`platformFromDeviceId`). 접두어가 없으면 `X-Device-Type`을 쓰고, 둘 다 없으면 400    | 접두어가 붙은 `deviceId`를 만든다                                                                                          |
| 토큰   | 기기·로그인 세션에 묶어 저장하고 `DeviceNotRegistered`면 비활성화하고 소유권 이전·세션 폐기·권한 거절 때 지운다(발급 실패는 아래) | Expo 토큰을 얻어 보고한다. 로그아웃 때 해제 요청을 보내도 서버가 세션 폐기로 다시 지운다. 세션이 끝나면 공개 해제를 보낸다 |
| 사유   | 활성 토큰이 없으면 기기 권한으로 건너뜀 사유를 정한다                                                                             | 사유를 알지 못한다                                                                                                         |

- 엔드포인트: `PUT /v1/notifications/push-devices/{deviceId}`(기기 보고, 1.14.2+), `DELETE /v1/notifications/token?deviceId=`(로그인한 기기의 로그아웃 해제, `UnregisterPushDevice`), `POST /v1/notifications/push-devices/unregister`(세션이 끝난 기기의 공개 해제, 1.15.1+). deprecated는 1.14.1 이하 앱의 `POST /v1/notifications/token` 하나이며 같은 UseCase(`ReportPushDevice`)로 위임하고 권한은 `GRANTED`로 저장한다.
- 토큰 발급 실패: 권한이 `GRANTED`·`PROVISIONAL`인데 `token`이 null이면(앱의 발급 15초 제한·오프라인) 한 번의 실패로 보고 기존 토큰 행을 지우지 않는다(`PushDevice.tokenChange`가 `KEEP`). 그 행의 `sessionId`·`payloadVersion`·`appVersion`만 이번 보고로 옮겨 로그아웃 정리가 지금 세션으로 찾게 한다. 응답 `hasActiveToken`은 남은 토큰이 활성인지다. `DENIED`·`NOT_DETERMINED`면 지운다. 출시된 1.13~1.15.0 앱의 보고에도 같은 규칙이 적용된다.
- 등록은 `(userId, deviceId)` 기준 upsert다. 같은 토큰을 다른 사용자나 다른 deviceId가 가지고 있으면 같은 트랜잭션에서 그 등록을 지우고 새로 등록해 토큰 소유를 옮긴다. 이전 소유자의 토큰 캐시도 비우고 `notification.delivery.report-push-device.owner.transferred`(새·이전 userId만, 토큰 값 없음)를 남긴다. 같은 토큰이 동시에 등록돼 `PushToken_token_key` 충돌이 나면 `…token-conflict.retried`(warn)를 남기고 새 트랜잭션에서 한 번만 다시 한다. 재시도도 충돌하면 DB 오류로 응답한다.
- `X-Timezone`이 없거나 UTC와 같은 이름이면(기기 시간대를 못 읽은 출시 앱) 기존 저장값을 유지한다. 값이 바뀌면 할 일 시각을 다시 계산한다([떠 있는 시각](todo-floating-time.md#시간대-변경)).
- 세션 결속: `PushDevice`·`PushToken`의 `sessionId`는 `Session`을 참조하며 `ON DELETE CASCADE`다. identity가 세션을 폐기하면(로그아웃·전체 로그아웃·비밀번호 변경·재설정·원격 종료·토큰 재사용 감지·탈퇴) notification 조회 Module(`NotificationPushDevicesQueriesModule`)이 여는 `SessionPushDeviceReleaserPort`가 그 세션의 기기와 토큰을 바로 지운다. 해제가 실패해도 세션 폐기는 막지 않고 `notification.delivery.release-session-push-devices.failed`(warn)만 남긴다. `sessionId`가 없는 1.14.1 이하 등록은 그대로 둔다.
- 만료된 세션: 기기·토큰이 묶인 만료 세션 행은 지우지 않는다(보관 기한 정리는 묶인 기기가 없는 만료 세션과 폐기 30일이 지난 세션만 지운다, [보안](security.md#식별-기록-보관-기한)). 그래서 갱신 기한(30일)이 지났거나 오프라인 로그아웃의 해제가 24시간 안에 닿지 못한 기기는 계정 푸시를 계속 받는다. 발송을 세션으로 거르면 오래 쉰 사용자의 재방문(`WINBACK`) 알림까지 막히므로 거르지 않는다. 대신 앱이 세션이 끝날 때 공개 해제로 `{ deviceId, token }`을 보낸다. 서버는 둘 다 맞는 등록(`PushToken.token`은 유일)만 그 기기의 토큰·권한 기록과 함께 지우고, 맞지 않아도 같은 200 `{ unregistered: true }`를 줘 등록 여부를 드러내지 않는다. 로그인 전 요청이라 IP마다 분당 20회다. 로그는 `notification.push.device-by-token.unregistered`(주인 ID·지운 수, 토큰 값 없음)이다.
- 오래된 토큰 정리: 매일 04:10 KST `notification.stale-push-token-prune.v1`(`DeactivateStalePushTokensUseCase`)이 마지막 기기 보고가 270일(`PUSH_TOKEN_STALE_AFTER_DAYS`) 넘은 활성 토큰을 끈다. 문장마다 500개, 한 실행 1분 예산이고 남은 토큰은 다음 날 이어 끈다. 끈 토큰의 사용자는 토큰 캐시를 비운다. 지우지 않고 끄므로 그 기기가 다시 보고하면(앱을 열면) 등록이 다시 켠다.
  - 정리 쿼리에 맞는 `isActive, updatedAt` 인덱스는 없어 활성 토큰을 훑는다. 지금 크기에서는 괜찮고, 느려지면 `updatedAt`에 `WHERE "isActive"` 부분 인덱스를 더한다.
  - 기준 시각은 활성 토큰의 `updatedAt`이다. 기기 보고(`REGISTER`·`KEEP`)가 `PushDevice.reportedAt`과 같은 보고 시각을 같은 저장에서 쓰고, 토큰을 끄는 경로만 이 값을 끈 시각으로 바꾸므로 활성 토큰에서는 곧 그 기기의 마지막 보고다. 1.14.1 이하 앱도 같은 보고 UseCase를 탄다.
  - 270일인 이유: 앱은 로그인·앱 복귀·토큰 변경·언어 변경 때마다 보고하므로 270일 무보고는 그 기기에서 9개월 동안 앱을 열지 않은 것이다. 가장 긴 재방문 알림(`WINBACK` 30일 쉼, 사용자 기준)보다 충분히 길어 재방문 알림을 막지 않는다. [FCM 토큰 관리](https://firebase.google.com/docs/cloud-messaging/manage-tokens)는 Android 등록이 270일 비활성이면 만료로 보고(그 뒤 Expo가 `DeviceNotRegistered`를 준다) 한 달 넘게 연결하지 않은 등록을 오래된 것으로 본다. APNs에는 이런 만료가 없어 서버가 끄지 않으면 지운 iPad·Mac에 계속 보낸다. 한 달은 재방문 알림을 막으므로 FCM 만료와 같은 270일로 둔다.
- 건너뜀 사유: 활성 토큰이 없으면 최근 `PUSH_DEVICE_STALE_AFTER_DAYS`(90일) 안에 보고한 기기의 권한으로 정한다(`noActiveTokenSkipReason`).

| 사유                            | 조건                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `NO_ACTIVE_TOKEN`               | 허용된 기기가 있거나, 보고한 기기가 없거나(1.14.1 이하 앱) 모든 보고가 90일을 넘음 |
| `PUSH_PERMISSION_NOT_REQUESTED` | 허용된 기기가 없고 `NOT_DETERMINED` 기기가 있음. 거절보다 먼저 센다                |
| `PUSH_PERMISSION_DENIED`        | 허용된 기기가 없고 `DENIED` 기기만 있음                                            |

## 배지와 중복 배너

사용자는 폰·태블릿·Mac 여러 기기로 받는다. 서버는 사용자의 활성 토큰 전부로 보낸다. 근거는 [Expo 메시지 형식](https://docs.expo.dev/push-notifications/sending-notifications/#message-request-format)이다.

- **중복 배너**: 메시지마다 알림 id로 만든 키(`pushCollapseKey`, `notification-<id>`)를 `tag`에 싣고, iOS 토큰(`PushToken.platform`이 `IOS`)에만 `collapseId`에도 싣는다. Expo 문서상 `collapseId`는 iOS에서 `apns-collapse-id`로 보관 중인 것과 이미 뜬 알림을 모두 바꾼다. Android에서는 FCM `collapse_key`인데 [FCM은 꺼진 기기에 collapse key를 4개만 남기고](https://firebase.google.com/docs/cloud-messaging/customize-messages/collapsible-message-types) 어느 것을 남길지 정하지 않아, 밤새 꺼진 기기는 알림이 4개를 넘으면 나머지를 잃는다. 그래서 Android에는 싣지 않는다(합치지 않는 메시지는 100개까지 보관한다). 이미 뜬 Android 알림은 `tag`(FCM `notification.tag`, expo-notifications가 알림 identifier로 쓴다)가 바꾸고, `tag`는 Android 전용이라 iOS는 무시한다. 그 밖의 플랫폼 값은 `collapseId`를 싣지 않는다(중복을 놓치는 편이 알림을 잃는 것보다 낫다). 그래서 청크 transport 실패 뒤 배치 재시도로 같은 알림이 두 번 가도 한 기기에는 한 번 보인다. 꺼진 Android 기기에 두 벌이 보관돼도 켜질 때 뒤 알림이 같은 `tag`의 앞 알림을 바꾼다. 알림 id가 다르면(다시 알림·새 알림) 키도 달라 바꾸지 않는다. `threadId`는 묶어 보일 뿐 바꾸지 않아 쓰지 않는다.
- **배지**: Expo `badge`는 문서상 iOS 전용이다(0이면 지운다, `allowsBadge`가 꺼져 있으면 OS가 무시한다). 서버는 앱 1.17.0 이상 기기(`PushToken.appVersion`, 기기가 보고한 네이티브 버전)에만 받는 사람의 안 읽은 수를 싣는다(`pushBadgeFor`). 1.15.1~1.16.0 앱도 열 때 배지를 안 읽은 수로 맞추지만 받은 수가 캐시와 같으면 다시 쓰지 않아, 다른 기기에서 읽은 뒤 서버가 실은 배지가 남는다. 1.17.0 앱은 조회할 때마다 다시 쓴다([앱 배지](../../mobile/docs/push-notifications.md#로그아웃과-배지)). OTA는 네이티브 버전을 올리지 않으므로 기준은 기기가 보고한 네이티브 버전이다. 안 읽은 알림이 없으면 0을 실어 지운다.
- **안 읽은 수**: 배지를 실을 기기가 있는 사람만 `CountPushBadgesUseCase`가 센다. 그 기기의 앱이 보는 종류만 세므로 알림함 단계(`all` 1.13.0~, `since-2.0.0`)마다 `countUnreadByUsers` 한 쿼리다(`GROUP BY userId`, 인덱스 `Notification_userId_isRead_createdAt_idx`, `UnreadNotificationCountReaderPort`, `notifications` slice의 `-queries` Module). 받는 사람 수와 상관없이 단건도 묶음도 많아야 두 쿼리다. 알림함 캐시(`NotificationCacheKey.unreadCount`)는 읽지도 쓰지도 않는다. 캐시는 알림 커밋 뒤 after-commit 작업이 비우는데 발송 작업과 동시에 돌아 이번 알림 전 값이 남아 있을 수 있어서다. 배지 기기가 없으면 세지 않는다. 알림은 발송 전에 커밋되므로 수에 이번 알림이 들어간다. 다른 기기에서 읽은 것은 다음 푸시나 그 기기를 열 때 맞는다.

## 큐와 작업 key

큐 규칙(이름·`defineQueue`·멱등)은 [작업과 이벤트](architecture/jobs-and-events.md#큐-정의)다. 푸시 큐는 `push-dispatches/infrastructure/jobs/*.queue.ts`(`push-delivery.v1`)와 `notifications/infrastructure/jobs/*.queue.ts`(`notification.v1`, receipt 확인 포함)에 있고, 예약 작업(`push-receipts`·`relay-outbox`)은 DLQ 없이 같은 큐의 예약 정의로 등록한다. 같은 원인 이벤트의 작업은 결정적 job id로 한 번만 저장된다.

| 큐                                            | 작업                                                                                                                   | key                                                                                                                                                                                      | 실패                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `notification.v1`                             | follow·nudge·cheer·billing·friend-completed·milestone                                                                  | `nudge-<id>`, `cheer-<id>`, `follow-new-<a>-<b>`, `follow-mutual-<user>-<friend>`, `billing-issue-<user>-<UTC 날짜>`, `friend-completed-<friend>-<현지 날짜>`, `milestone-<user>-<단계>` | 2회 재시도 뒤 `notification-dead-letter.v1`(14일 보관, 기록만)    |
| `notification.v1`                             | `push-receipts`(5분 예약, `missed: skip`)                                                                              | 예약 key `push-receipts-scheduler`                                                                                                                                                       | 2회 재시도                                                        |
| `push-delivery.v1`                            | `deliver-dispatches`(거래성 `priority 10`·마케팅 `0`, 일반 worker + `minPriority 10` worker), `relay-outbox`(1분 예약) | publication 집합의 SHA256                                                                                                                                                                | 5회 재시도 뒤 `push-delivery-dead-letter.v1`가 outbox를 다시 연다 |
| `operations.broadcast-fan-out.v1`             | `fan-out-campaign`                                                                                                     | `broadcast-fan-out-<campaignId>-<cursor 또는 start>`                                                                                                                                     | 5회 재시도 뒤 DLQ가 캠페인을 `FAILED`로 닫음                      |
| `operations.broadcast-delivery.v1`            | `deliver-group`(수신자 현지 시각 발송, `startAfter`)                                                                   | `broadcast-delivery-<campaignId>-<startAfter>-<첫 사용자>`                                                                                                                               | 5회 재시도 뒤 DLQ가 운영 경보만 올림                              |
| `retention.v1`                                | `retention-stage-sweep`(매분 예약, `missed: once`)                                                                     | 예약 key                                                                                                                                                                                 | 4회 재시도                                                        |
| `notification.marketing-consent-reconfirm.v1` | `reconfirm-marketing-consents`(매시 정각 `missed: skip`, 현지 야간 사용자는 다음 낮 실행으로)                          | 예약 key `hourly-marketing-consent-reconfirm-scheduler`                                                                                                                                  | 2회 재시도. 멱등은 `marketingReconfirmedAt` 조건부 UPDATE         |
| `notification.history-purge.v1`               | `daily-notification-history-purge-scheduler`(03:50 KST, `missed: skip`)                                                | 예약 key                                                                                                                                                                                 | 2회 재시도. 멱등이고 남은 행은 다음 날 이어 지운다                |
| `notification.stale-push-token-prune.v1`      | `daily-stale-push-token-prune-scheduler`(04:10 KST, `missed: skip`)                                                    | 예약 key                                                                                                                                                                                 | 2회 재시도. 멱등이고 남은 토큰은 다음 날 이어 끈다                |
| `todo-reminder.v1`, `timezone-reminder.v1`    | 리마인더(`todo-reminder.v1`은 20건 묶음을 이어 꺼내고 작업마다 끝냄), `send-series-paused-notice`                      | `reminder_<todoId>_<슬롯>`([슬롯과 실제 간격](todo-floating-time.md#지난-단계는-건너뛴다)), `series-paused_<userId>_<마지막 활동일>`                                                     | 큐 정의의 재시도                                                  |

key builder는 slice마다 `*-job-keys.constants.ts`(`notification-job-keys`·`push-delivery-job-keys`·`reminder-job-keys`)와 각 큐 모듈의 순수 함수다. 다른 Context는 상태를 바꾼 트랜잭션 안에서 `NotificationEventQueuePort`(`notification-notifications-queries.public.ts`)로 이벤트를 넘기고 기다린다. 작업 행이 그 변경과 함께 커밋되므로(트랜잭셔널 아웃박스) 커밋 직후 프로세스가 멈춰도 알림을 잃지 않고, 저장 실패는 호출자의 트랜잭션을 되돌린다. 사례: 팔로우·친구 성립·응원·넛지·첫 친구 마일스톤.

할 일 콕과 독촉 콕은 각각 번호를 매긴다. `nudge-<id>`가 이미 있으면 `NotificationQueueAdapter`가 저장된 작업의 출처(`todoId`가 있으면 할 일 콕), 번호, 수신자를 비교한다. 같은 사건이면 기존 작업을 유지한다. 같은 사건임을 확인할 수 없으면 새 작업에만 `todo-nudge-<id>-<수신자>` 또는 `reminder-nudge-<id>-<수신자>`를 쓴다. 두 키 모두 기존 `nudge-sent` payload를 쓴다.

콕·응원 재처리 시 `SendNotificationWithDeduplicationUseCase`는 수신자·출처·사건 번호별로 잠근 뒤 `Notification` 행이 있으면 발송을 건너뛴다. 알림·발송·아웃박스는 같은 트랜잭션에서 저장한다. 배포할 때 이 잠금을 쓰는 worker를 먼저 교체하고 발행자를 바꾼다. 구 worker는 재처리할 때 중복을 막지 못하고, 구 발행자는 키 충돌을 구별하지 못한다.

다시 알림(`send-snoozed-reminder`)은 같은 `todo-reminder.v1`에 key `reminder-snooze_<todoId>_<누른 알림 id>`, `startAfter` 10분 뒤로 넣어 같은 알림을 두 번 눌러도 작업이 하나다. 알림 행은 단계 `snooze`(`SNOOZED_TODO_REMINDER_STAGE`)·울릴 시각(`metadata.remindAt`)과 회차 칸(`reminderOccurrenceKey`)의 누른 알림 id로 유니크 인덱스(할 일 + 종류 + 단계 + 회차)가 한 번만 받는다. 회차 단계(60·10분)와 겹치지 않고, 다시 온 알림에서 또 누르면 새 알림 id라 다시 울린다. 같은 알림을 다시 누르면 새로 넣지 않고 그 작업 payload의 `remindAt`을 돌려준다(`JobQueuePort.findPayload`, pg-boss `findJobs`의 id 조회). 문구는 보낼 때 시작까지 10분이 넘게 남았으면 리마인더와 같은 남은 분, 10분 안이면 곧 시작(`TODO_REMINDER_SNOOZED_BEFORE_START`), 시각이 없거나 지났거나 120분보다 멀면 다시 알림(`TODO_REMINDER_SNOOZED`)이다(`snoozedReminderTiming`).

DB 연결: 앱 풀(`DATABASE_POOL_MAX` 기본 10)과 pg-boss 풀(`max: 3`)은 따로다. 각 작업은 짧은 transaction(claim·finalize·outbox 쓰기) 동안만 연결을 잡고 Expo 호출과 commit 뒤 enqueue 중에는 잡지 않는다. fan-out 한 페이지는 알림·dispatch·outbox 500건씩을 한 transaction에 쓴다. worker 동시성을 늘릴 때는 풀 크기를 함께 본다.

## 관리자 브로드캐스트 캠페인

v1 전체·지정 발송과 v2 캠페인은 `purpose`를 받는다. 생략한 요청과 목적이 없는 기존 캠페인은 `TRANSACTIONAL`이다. 광고성 공지는 `ENGAGEMENT`를 지정한다. `force`를 켜도 푸시 직전의 수신 동의와 야간·빈도 제한을 따른다. 알림함 저장과 기기 발송은 별개다. 캠페인 목적은 요청 ID 중복 판정에 포함한다.

[워커 교체](deployment.md#호환되지-않는-워커-교체)가 끝난 뒤 관리 도구에서 `ENGAGEMENT`를 사용한다. 임시 API는 v1 전체·대상 지정 발송과 v2 캠페인 생성의 광고성 요청을 저장하기 전에 `503 ADMIN_1406`으로 거절한다. 변경이 끝나면 같은 요청 ID로 다시 보낸다. 목적을 생략한 요청은 이전처럼 `TRANSACTIONAL`이다.

`POST /v2/admin/notifications/broadcasts`는 캠페인을 만들고 첫 분배 작업을 같은 transaction에 등록한 뒤 202와 `campaignId`를 돌려준다. 요청 ID가 같은 재요청은 처음 캠페인을 돌려주고(내용이 다르면 409 `ADMIN_1405`), 대상이 없으면 404 `ADMIN_1402`다. 관리자마다 분당 5회까지다.

분배 작업은 대상 사용자를 ID 순서로 500명씩 읽어 수신자 언어의 문구(`localizedContent`, 없으면 `title`·`body`)로 캠페인 key(`admin-broadcast:<campaignId>`)가 붙은 알림을 만든다. `delivery`가 `RECIPIENT_LOCAL_TIME`이면 알림 대신 시각별 발송 작업(`operations.broadcast-delivery.v1`)을 등록한다. 분배·발송 작업은 마케팅 차선(`priority: 0`)이다. 페이지 저장과 cursor 전진이 한 transaction이라 worker가 죽어도 다음 시도가 마지막 커밋 cursor부터 이어 가며, 한 실행이 60초를 넘기면 다음 cursor 작업을 남긴다. 탈퇴·정지된 사용자는 다음 페이지 조회에서 빠지고, 수신 설정·야간·빈도 제한·토큰 상태는 발송 시점에 공용 정책으로 판단한다.

`GET /v2/admin/notifications/broadcasts/{campaignId}`는 분배 진행(`recipients.processed`·`queued`), 사용자별 발송 상태(`dispatches`, 사유별 `skippedByReason`), 기기별 전달 결과(`deliveries`)를 집계한다. `queued`는 알림을 만들어 대기열에 올린 수이며 전달 수가 아니다. v1 `POST /v1/admin/notifications/broadcast`는 deprecated다. 같은 캠페인으로 접수하고 v1 응답 shape(`successCount`=대기열에 올릴 대상 수)를 유지한다.

리텐션 실험은 단계 정책·예약만 소유한다. 발송할 단계는 공용 알림 발행(`purpose=ENGAGEMENT`, 단건 dispatch)으로 넘기므로 빈도 제한·광고성 동의·야간 억제·토큰 정리·receipt가 다른 알림과 같다.

외부 제약: [Expo 공식 sending 문서](https://docs.expo.dev/push-notifications/sending-notifications/)는 15분 receipt 확인과 24시간 보관, 초당 600건 한도와 `MessageRateExceeded` backoff를 설명한다.
