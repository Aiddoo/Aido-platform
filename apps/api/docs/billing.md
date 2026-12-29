# 구독 결제 처리

RevenueCat 웹훅(`POST /v1/webhooks/revenuecat`)·스토어 상태 대조·보상 기간 처리를 바꿀 때 읽는다. 프리미엄 판단·한도는 [유료 기능과 권한](entitlements.md)에 있다.

## SANDBOX 결제

- 웹훅의 `environment`(SANDBOX·PRODUCTION)는 구독 행(`Subscription.environment`)과 처리 원장(`SubscriptionEventReceipt.environment`)에 남긴다. 환경을 모르는 행은 null이다.
- **SANDBOX 구매도 프리미엄을 준다.** App Review는 운영 서버에 sandbox 결제로 구매를 확인하므로 막으면 심사가 거절될 수 있다. TestFlight 테스터도 같은 경로다.
- SANDBOX는 매출이 아니다. 시작·완료 로그(`billing.subscription.webhook.*`)와 운영 알림 payload에 `environment`를 싣고, 알림은 샌드박스임을 표시한다. 현재 서버는 매출·구독자 지표를 계산하지 않으며, 새 지표를 만들면 `environment = 'SANDBOX'` 행을 뺀다.
- 운영 알림의 RevenueCat 고객 링크는 공개 프로젝트 ID `REVENUECAT_PROJECT_ID`가 있을 때만 붙는다.
- 운영 알림 payload(`SubscriptionEventPayloadReadModel`)는 웹훅 값(금액·통화·국가·만료·기간 유형·사유·바뀔 상품·이전 계정)을 이벤트 종류와 상관없이 같은 이름으로 싣고, 반영 뒤 프리미엄 상태(`premium`: 출처·쌓아 둔 보상 일수)를 붙인다. 알림 어댑터가 이 값을 operations가 소유한 `SubscriptionNoticeInput`으로 필드마다 옮겨 `AdminEventNotifierPort`(`operations-admin-notices.public`)에 넘기며, 앱 사용자 ID는 싣지 않는다. 의존은 billing → operations 한 방향이다. 사용자 블록 조회와 표시는 operations가 맡는다([관리자 알림](admin-notifications.md#결제-알림)).
- **운영(`APP_ENV=production`, 미설정이면 `NODE_ENV=production`)은 RevenueCat Test Store(`store: TEST_STORE`) 이벤트를 처리하지 않는다.** Test Store 구매는 실제 결제가 없고 개발 빌드의 로컬 사용자로 오므로, 번역기가 `skipped`로 거르고 200으로 받은 뒤 `billing.subscription.webhook.skipped`(`reason: TEST_STORE`) info 로그만 남긴다. 경보는 올리지 않는다. 대시보드 웹훅 연동은 하나(Environment Both·App All)이고 앱 필터는 "한 앱 또는 전체"뿐이라 Test Store만 거를 수 없으므로 서버 ACL이 유일한 방어선이다. App Store·Play SANDBOX는 위처럼 그대로 처리하고, 개발·스테이징·로컬 서버는 Test Store도 처리한다.

## 결제 실패와 결제 유예

결제가 실패하면 RevenueCat은 `BILLING_ISSUE`와 `CANCELLATION`(`cancel_reason: BILLING_ERROR`)을 함께 보낸다. App Store·Play가 결제를 다시 시도하는 결제 유예(최대 16·30일) 동안 RevenueCat은 엔타이틀먼트를 유지하므로 서버도 따른다.

| 시점                             | 서버 판단                                                                                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `BILLING_ISSUE`                  | `grace_period_expiration_at_ms`를 `Subscription.gracePeriodEndsAt`에 남긴다. null(유예 미사용)이면 바꾸지 않는다. 결제 문제 알림은 그대로 |
| 유예 중(취소 상태 포함)          | 프리미엄. 쌓아 둔 보상은 시작하지 않는다(`/me`의 `premiumPeriodEndsAt`·`premiumBillingGraceEndsAt`은 유예 끝)                             |
| 결제 복구(`RENEWAL`)             | 유예를 지우고 새 만료 시각까지 프리미엄. 보상은 시작한 적이 없어 다시 쌓거나 일수를 올리지 않는다                                         |
| 유예 끝(`EXPIRATION` 또는 sweep) | 쌓아 둔 보상이 유예 끝 시각부터 한 번 시작한다. `EXPIRATION`은 유예를 지우고 만료 시각을 유예가 실제로 끝난 시각으로 남긴다               |

`/me`의 `premiumBillingGraceEndsAt`(`storeBillingGraceEndsAt`)은 지금 체인이 유예 중일 때만 값이 있고, 앱은 이 값으로 "자동 갱신 꺼짐" 대신 결제 확인 안내를 보여 준다. 유예를 쓰지 않는 스토어 설정이면 결제 실패를 `/me`로 알 수 없다.

TS 판단(Billing `isStoreEntitlementValid`, Access `resolvePaidAccessDeadline`)과 SQL(billing `validStoreEntitlementCondition`·`storeEntitlementExistsCondition`)은 같은 규칙(`storeEntitlementEndsAt`)을 쓴다. Access의 여러 사용자 조건(`activeSubscriptionCondition`)과 권한 상태 조회는 구독 테이블을 직접 읽지 않고 `billing-subscriptions.public`의 SQL 조건·관계 조건(`storeEntitlementWindows`)을 붙여 한 문장으로 읽는다.

## 끊은 보상 기간

스토어가 유효해지는 동안 진행 중이던 보상은 그 시각에 끝내고 남은 길이를 ms 그대로(`PremiumGrant.durationMs`) 다시 쌓는다. 표시 일수(`durationDays`·`bankedDays`)만 올림하므로 같은 기간을 여러 번 끊어도 기간이 늘거나 줄지 않는다.

## TRANSFER

RevenueCat `TRANSFER`에는 `app_user_id`·`product_id`가 없고 `transferred_from`·`transferred_to`만 온다. 전용 스키마(`revenueCatTransferWebhookPayloadSchema`)로 받고, 다른 이벤트는 일반 웹훅 스키마(`revenueCatWebhookPayloadSchema`)로 엄격하게 검증한다. `transferred_to` 중 우리 사용자로 매핑되는 첫 값(User.id 또는 `User.storeAppUserId`, DB 칼럼 `revenueCatUserId`)이 받은 사용자다. 넘겨준 사용자의 행을 옮긴 뒤 두 사용자를 id 순으로 잠가 함께 다시 계산하고 캐시를 비운다. 형식이 틀린 웹훅은 `billing.subscription.webhook.invalid`(`eventType`·`issueCount`)로 남는다.

## 행이 없는 체인의 갱신

탈퇴(hard delete)로 `Subscription` 행이 함께 지워진 계정의 구매를 새 계정이 복원하면 `TRANSFER`로 옮길 행이 없다(RevenueCat `TRANSFER` payload에는 상품·만료 시각이 없다). 그 체인의 `RENEWAL`이 오면 payload(상품·만료·구매 시각·환경·원 거래 ID)로 행을 만들고 다시 계산한다(`billing.subscription.chain.adopted`). 다음 갱신 전까지는 복원한 계정이 프리미엄이 아니다.

## 만료 웹훅을 잃었을 때

`premium-grant-sweep`(10분 주기)이 User projection은 ACTIVE인데 Access 판단으로 끝난 사용자(스토어 엔타이틀먼트(자동 갱신 유예 3시간·결제 유예 포함)가 끝났고 진행 중인 보상이 없음)를 500명씩 다시 계산해 FREE(또는 이어지는 보상 기간)로 저장하고 캐시를 비운다(`billing.premium-access.lapsed.swept`). 정리 전에도 권한·스케줄러 판단은 만료를 반영한다.

## 보상 취소

`RevokePremiumGrantUseCase`(출처 키 기준)는 기간을 지우지 않고 REVOKED로 남기며, 진행 중이면 지금 끝내고 다시 쌓아 둔 남은 기간도 함께 취소한다. 공개·관리자 HTTP 경로는 없고 운영 작업에서 UseCase로 호출한다.

## 상품 변경

RevenueCat `PRODUCT_CHANGE`는 정보성 안내다. `product_id`는 바꾸기 전 상품, `new_product_id`는 바꾼 대상이고 `expiration_at_ms`는 바꾸기 전 상품의 만료다. 실제 적용 신호는 App Store·Stripe가 `RENEWAL`, Google Play가 `INITIAL_PURCHASE`(새 체인)다([이벤트 필드](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields), [구독 관리](https://www.revenuecat.com/docs/subscription-guidance/managing-subscriptions)). 그래서 서버는 `PRODUCT_CHANGE`에서 상품·만료·상태를 바꾸지 않고 `Subscription.nextProductId = new_product_id ?? null`만 남기고(갱신 뒤 늦게 온 지난 기간의 안내는 무시), `RENEWAL`·`INITIAL_PURCHASE`가 `productId`를 이벤트 상품으로 맞추고 `nextProductId`를 비운다. `/me`의 `premiumPlanType`은 지금 기간 상품(`planType()`), 연간 갱신 안내는 다음 결제 상품(`renewingPlanType()` = `nextProductId ?? productId`)으로 판단한다.

## 웹훅 실패 응답

RevenueCat은 non-2xx 응답이면 웹훅을 다시 보낸다([웹훅](https://www.revenuecat.com/docs/integrations/webhooks): 5·10·20·40·80분 간격 최대 5회). 처리 원장(`SubscriptionEventReceipt`)은 구독 변경·결제 문제 푸시 잡과 같은 트랜잭션이라, 실패하면 함께 롤백돼 다시 받은 웹훅이 한 번만 반영된다.

같은 앱 사용자의 웹훅은 한 번에 하나만 반영한다. 트랜잭션 첫 문장에서 `MutationLockPort.tryAcquire`로 `SubscriptionLockKeys.webhook`(PostgreSQL advisory xact lock)을 기다리지 않고 잡고, 다른 요청이 잡고 있으면 429다. 잠금은 커밋·롤백 때 풀리고 인스턴스 수와 상관없이 하나다. 커밋 뒤 캐시 정리·알림은 잠금 밖이다.

| 실패                                                             | 응답 | 처리                                                                                         |
| ---------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------- |
| 계약과 다른 원문                                                 | 200  | 로그 + 운영 경보 `billing.subscription.webhook.invalid`                                      |
| 처리 대상 없음(`SUBSCRIPTION_1602` 사용자·`1604` 체인·필수 시각) | 200  | 운영 경보 `billing.subscription.webhook.processing.failed`, 사용자가 확인되면 상태 대조 예약 |
| 사용자 웹훅 잠금 경합(`SUBSCRIPTION_1605`)                       | 429  | RevenueCat 재전송                                                                            |
| DB·잠금 대기 등 일시 실패                                        | 5xx  | 로그만 남기고 RevenueCat 재전송에 맡긴다                                                     |
| 커밋 뒤 캐시 무효화 실패                                         | 200  | 이미 반영돼 재전송이 원장에 막히므로 운영 경보로 올린다                                      |

웹훅 실패 경보는 tag `eventKind`·`store`·`storeEnvironment`(SANDBOX·PRODUCTION·unknown)를 싣는다. Sentry의 `environment`는 배포 환경(APP_ENV)이라 결제 환경은 `storeEnvironment`다. SANDBOX도 App Review 경로라 심각도는 같은 error다.

처리하지 않는 이벤트(`TEST`·`SUBSCRIBER_ALIAS` 등)는 실패가 아니라 200과 `billing.subscription.webhook.ignored` 로그만 남긴다. 사용자를 찾기 전에 판정하므로 대시보드 "Send test event"처럼 우리 사용자가 아닌 이벤트도 경보가 없다.

## 웹훅 뒤 스토어 상태 대조

RevenueCat은 웹훅을 받은 뒤 REST API로 구독자 상태를 다시 읽기를 권한다([웹훅](https://www.revenuecat.com/docs/integrations/webhooks): "we recommend calling the GET /subscribers REST API endpoint after receiving any webhook"). 서버는 웹훅을 신호로 보고, 처리 원장에 새로 기록된 이벤트마다 같은 트랜잭션에 `store-subscription-reconcile.v1` 잡을 넣는다. 1분 구간마다 사용자당 잡 하나로 묶고(idempotency key `store-subscription-reconcile_<userId>_<구간 시작>`, 구간이 끝난 뒤 시작), 재시도 3회·backoff·만료 5분이다.

구독 이전 시 양쪽의 프리미엄을 다시 계산한다. 체인이 모두 이동하므로 새 소유자의 사용자 ID로 대조를 예약한다. 이전 소유자에게 구매 시 예약된 작업이 남아 있어도 새 소유자의 구독을 대신 확인할 수 없다.

`ReconcileStoreSubscriptionsUseCase`는 사용자의 ACTIVE·CANCELLED 체인 행을 스토어 상태로 맞춘다. 스토어 읽기는 트랜잭션 밖에서 하고, 실패하면 아무것도 바꾸지 않고 던져 잡이 다시 시도한다. 재시도가 끝나면 운영 경보 `billing.subscription.reconcile.failed`를 올린다.

| 스토어 상태                     | 우리 행                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| 접근 없음(`gives_access=false`) | 아직 엔타이틀먼트를 주는 행을 지금 끝낸다(EXPIRED). 놓친 환불·만료, Play 요금제 교체로 남은 옛 체인 |
| 접근 있음                       | 만료(`current_period_ends_at`)·자동 갱신(ACTIVE/CANCELLED)·체험 여부·상품을 스토어 값으로 맞춘다    |
| 스토어가 모르는 체인            | 바꾸지 않는다                                                                                       |

바뀐 칸이 있을 때만 프리미엄을 다시 계산하고 캐시를 비운다. 로그는 잡 묶음마다 사용자 ID 없는 요약 한 건 `billing.subscription.reconcile.completed`(`jobCount`·`correctedUserCount`·`correctedChainCount`·`unchangedCount`·`fields`·`failedCount`·`errorTypes`)이고, 실패나 형식이 틀린 잡이 있으면 warn이다. 어느 사용자가 실패했는지는 재시도가 끝난 뒤의 운영 경보에만 싣는다. 대조 결과는 Discord로 보내지 않는다. 결제 채널은 RevenueCat 이벤트 카탈로그만 다루고, 고침은 사람이 손댈 일이 없으며 반복 실패만 운영 경보로 올린다.

API는 REST v2 [구독 검색](https://www.revenuecat.com/docs/api-v2/subscription)(`GET /projects/{project_id}/subscriptions?store_subscription_identifier=`)을 쓴다. 이 검색은 App Store 체인의 어떤 거래 ID나 Play의 어떤 주문 ID도 받으므로, 우리 체인 키 `Subscription.storeSubscriptionId`(DB 칼럼 `revenueCatId`, 웹훅의 `original_transaction_id`)로 행과 1:1로 맞는다. 응답의 [Subscription](https://www.revenuecat.com/docs/api-v2/subscription-data-model)은 `gives_access`·`auto_renewal_status`·`status`(`trialing` 등)·`current_period_ends_at`을 주므로 교체된 Play 체인·환불·체험을 웹훅 없이 판별한다. 상품 ID는 RevenueCat 내부 ID라 [상품 조회](https://www.revenuecat.com/docs/api-v2/product)의 `store_identifier`(Play는 `상품:기본요금제`)로 바꾸고 프로세스 안에서 한 번만 읽는다.

- 고객 단위 목록(`/customers/{id}/subscriptions`)은 `store_subscription_identifier`가 최신 거래·주문 ID라 우리 행과 바로 맞지 않아 쓰지 않는다.
- v1 `GET /subscribers`는 상품 ID로 묶여 같은 상품의 여러 체인을 구분하지 못하고, 없는 고객을 만드는 부작용이 있어 쓰지 않는다.
- 레이트 리밋([API v2](https://www.revenuecat.com/docs/api-v2)): Customer Information 480회/분, Project Configuration 60회/분. 대조는 체인마다 한 번, 상품은 프로세스당 한 번이다. 호출은 `revenuecat` 외부 호출 정책(bulkhead 2, 연속 5회 공급자 장애에 회로) 안에서 하고 재시도는 pg-boss 한 층이다.
- 설정: `REVENUECAT_API_V2_SECRET_KEY`와 `REVENUECAT_PROJECT_ID`가 모두 있어야 켜진다. 없으면 시작할 때 `billing.subscription.reconcile.disabled`를 한 번 남기고 잡을 넣지 않는다(웹훅 처리만 한다). 키는 RevenueCat 대시보드 Project settings → API keys에서 **V2**로 만들고 권한은 읽기 둘(`customer_information:subscriptions:read`, `project_configuration:products:read`)만 준다. v1 키는 v2에서 동작하지 않는다.
- Google Play는 요금제를 바꾸면 새 구매 토큰(새 체인)이 생기고 옛 토큰은 `linkedPurchaseToken`으로 무효화해야 한다([Play 구독](https://developer.android.com/google/play/billing/subscriptions)). 옛 체인의 EXPIRATION은 만료 시각이 저장값보다 일러 무시되지만, 대조가 스토어의 `gives_access=false`를 보고 옛 체인을 끝낸다.

## 공급자 경계

RevenueCat이 보내는 모양은 `subscriptions/infrastructure/adapters/revenuecat`에만 있다(`*.wire.ts`·웹훅 원문 스키마·번역기·웹훅 어댑터·상태 조회 어댑터). 웹훅은 `StoreWebhookPort`(`authenticate(headers)`·`translate(body)`)로 받는다. 컨트롤러의 `StoreWebhookGuard`가 `authenticate`로 Authorization을 확인하고(비밀 + `timingSafeEqual`, 다르면 `SUBSCRIPTION_1601`), 컨트롤러가 `translate`가 만든 이벤트를 `ApplyStoreSubscriptionEventUseCase`에 넘긴다. 계약과 다른 원문과 운영의 Test Store 구매는 어댑터가 로그·경보를 남기고 `null`이라 200으로 닫는다. RevenueCat 어댑터(`RevenueCatStoreWebhookAdapter`)는 원문을 `translateRevenueCatWebhook`으로 검증해 공급자를 모르는 `StoreSubscriptionEvent`(kind: `STARTED`·`RENEWED`·`CANCELLED`·`REFUNDED`·`UNCANCELLED`·`EXPIRED`·`BILLING_ISSUE`·`PRODUCT_CHANGE_SCHEDULED`·`EXTENDED`·`TRANSFERRED`·`IGNORED`)로 바꾸고, `ApplyStoreSubscriptionEventUseCase`가 구독 행과 프리미엄에 반영한다. 환불(`CANCELLATION` + `CUSTOMER_SUPPORT`)·`RC_BILLING`→`WEB_BILLING`·빠진 시각(0)·원 거래 ID 대체 같은 공급자 규칙은 번역기 한 곳이다. 같은 폴더에 상태 대조 REST 어댑터, 운영 알림의 고객 화면 주소(`RevenueCatCustomerConsoleAdapter` → `StoreCustomerConsolePort`)가 있다. 웹훅 경로·응답·DB 칼럼 `revenueCatId`·`revenueCatUserId`·웹훅 원문 스키마(`revenuecat-webhook.wire.ts`)는 운영 계약이라 그대로 두고 Drizzle 코드 이름만 공급자 중립(`storeSubscriptionId`·`storeAppUserId`)으로 쓴다.

두 번째 공급자(예: 토스 웹 정기결제)를 붙일 때는 그 공급자의 `StoreWebhookPort` 어댑터와 컨트롤러가 같은 `StoreSubscriptionEvent`를 만들면 도메인·`/me`·알림은 그대로다. `SUBSCRIPTION_PROVIDERS`에 값을 더하고, 행마다 공급자를 저장해야 하면 그때 칼럼을 추가한다. 스토어가 갱신을 대신해 주지 않는 정기결제는 결제를 우리가 일으키므로 결제를 일으키는 포트(빌링키 결제·취소)와 자체 갱신 스케줄러가 필요하고, 결제 결과를 같은 이벤트(`RENEWED`·`BILLING_ISSUE`·`EXPIRED`)로 넣는다. 공급자가 둘이 되어 고르는 규칙이 생기기 전에는 레지스트리·전략을 만들지 않는다.

## 구조

billing은 slice 둘이다. `premium-grants`는 보상 기간 Aggregate와 프리미엄 판단·projection(`ProjectPremiumAccessUseCase`, User 칸은 identity `UserSubscriptionProjectionPort`로 쓴다)을 소유하고, `subscriptions`는 스토어 구독 체인·웹훅·RevenueCat ACL·상태 대조·체험/갱신 안내를 소유한다. 두 slice가 함께 쓰는 순수 판단(프리미엄 규칙, 요금제, 안내 기간, 스토어 갱신 유예, 기간 유형 읽기)은 `billing/shared/domain`, 결제 안내 공통 포트(`BillingNotice`)는 `billing/shared/application/ports`에 있다. 묶음 발송(`SweepBillingNoticesUseCase`)은 `premium-grants`의 UseCase이고 subscriptions가 체험·갱신 안내에 함께 쓴다. Nest 모듈은 `subscriptions → premium-grants` 한 방향이다. 형제 slice를 읽는 규칙은 [의존 규칙](architecture/structure.md#의존-규칙과-강제)이다.

- 모든 시각은 `Temporal.Instant`이고 UseCase는 `ClockPort`로 지금을 읽는다. 처리기·스케줄이 시각을 따로 넘기는 UseCase(`Sweep*`·`Reconcile*`·`Revoke*`·안내)는 `now` 명령 필드를 받는다.
- 다른 Context에 여는 문: `billing-premium-grants.public`(`BillingPremiumGrantsModule`·`PremiumAccessReaderPort`·`PremiumGranterPort`. `PremiumAccessReadModel`의 시각은 Date), `billing-subscriptions.public`(스토어 엔타이틀먼트 끝 판단, `STORE_RENEWAL_GRACE_MS`, 엔타이틀먼트 SQL 조건). 소비자는 클래스 토큰으로 주입받는다.
- 웹훅 반영은 UseCase 넷이다. `ApplyStoreSubscriptionEventUseCase`가 실패를 나누고 커밋 뒤 캐시 정리·운영 알림·로그를 맡고, 이전은 `TransferSubscriptionsUseCase`, 그 밖의 체인 이벤트는 `ApplySubscriptionChainEventUseCase`(웹훅 잠금 → 사용자 잠금 → 처리 원장 → 대조 예약)가 한 트랜잭션에서 반영한다. 체인 행 변경과 프리미엄 계산은 `ChangeSubscriptionChainUseCase`, 이벤트 종류별 전이는 도메인 서비스 `applySubscriptionChange`다. 스토어 고객 ID(`StoreCustomerId`)는 `SubscriptionUserReaderPort.findFirstByStoreCustomerIds`·`listByStoreCustomerIds`가 한 문장으로 읽는다(앞선 ID 우선).
- 큐 `premium-grant-sweep.v1`(10분, `missed: skip`)과 `store-subscription-reconcile.v1`은 `defineQueue`로 정의한다. 대조 큐는 스케줄이 없고 웹훅이 넣는다. payload는 배포 순간 쌓인 작업과 같은 `{ name, data }` 모양이다. 형식이 틀린 작업은 큐 어댑터가 그 작업만 실패시킨다.
