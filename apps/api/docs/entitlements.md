# 유료 기능과 권한

권한·한도·플랜 숫자·만료 판단을 바꾸거나 유료 기능을 더할 때 읽는다. 판단은 access Context(`feature-grants`·`quota-charges` slice와 공유 도메인 `access/shared`)가 소유하고, 결제 공급자 처리는 [결제](billing.md)에 있다.

## 판단하는 곳

누구인가(주체 `tier`)와 어느 요금제의 값을 받는가(`plan`)를 나눈다. 주체는 FREE·PREMIUM(유효한 스토어 구독 또는 보상 기간)·ADMIN 셋이고 출시 앱 표시(관리자 라벨)에만 쓴다. 요금제는 `PLANS`(`free`·`premium`) 둘이고 `planOfTier`가 ADMIN을 `premium`으로 옮긴다. 기능·횟수·개수·공정 사용 상한·길이 상한·휴면 제외는 모두 요금제로만 정하므로 ADMIN은 프리미엄과 같은 기능·한도를 받고 무제한 경로가 없다. 결제 사실(`isPremium`)은 [paid-access.domain-service](../src/modules/access/shared/domain/paid-access.domain-service.ts)의 `hasPaidAccess`이고 ADMIN 역할을 반영하지 않는다. 플랜 숫자는 `@aido/api/vocabulary`의 `PLAN_CATALOG` 한 곳에만 두고(출시 앱이 읽는 `PREMIUM_FEATURES`는 그 부분집합), 판단은 [entitlement.domain-service](../src/modules/access/shared/domain/entitlement.domain-service.ts)의 `resolveAccessSubject`→`resolveFeatureEntitlement`/`resolveFeatureLimit`/`resolveQuotaLimit` 하나다. 무제한으로 보이는 프리미엄 quota에 `fairUse.premium`이 있으면 서버는 그 상한으로 막고(`resolveQuotaLimit`), 출시 앱 응답은 표시 한도(null)를 그대로 보여 준다. AI 사용자 일 비용 예산은 요금제와 무관하게 모두 같다.

| 질문                         | 쓰는 곳                                                                                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 이 기능을 쓸 수 있나·한도는  | `EntitlementReaderPort`의 `can`/`findFeatureLimit`(잠금 뒤 재확인은 `canInTransaction`/`findFeatureLimitInTransaction`), 전체는 `getEntitlements`(tier·plan·isPremium·features), 거부는 `assertEntitled`(기능별 기존 ErrorCode) |
| 여러 사용자를 SQL로 고를 때  | `access-feature-grants-persistence.public`의 `premiumAccessCondition`/`freeAccessCondition`/`activeSubscriptionCondition`                                                                                                       |
| 프리미엄 출처·기간 표시(/me) | `PremiumAccessReaderPort`(`billing-premium-grants.public`). 권한 판단에는 쓰지 않는다                                                                                                                                           |
| 돈이 드는 횟수(AI·녹음 정리) | `QuotaLedgerPort`(`access-quota-charges.public`)의 `reserve`→`commit`/`refund`, 표시는 `read`가 주는 `featureQuota`.                                                                                                            |

## 사용 횟수 원장

원장(`ReserveQuotaUseCase` 등, 공개 문은 `QuotaLedgerPort`)은 AI 호출 전에 사용자 행 잠금 UoW 안에서 최신 권한으로 집행 한도(`resolveQuotaLimit`)를 다시 읽고 카운터를 올린 뒤 `QuotaCharge`(RESERVED)를 남긴다. 결과를 주면 COMMITTED, 실패·빈 결과면 REFUNDED로 조건부 전이해 환불은 정확히 한 번이다. `Idempotency-Key`가 같으면 COMMITTED는 `isAlreadyCommitted`(차감 없음), 처리 중이면 AI_1314, 환불된 키는 같은 행에서 다시 차감한다. 기간은 KST 달력 월(`QuotaWindow`)이고, AI_PLAN은 출시 앱과 같은 `User.aiUsageCount`·`aiUsageResetAt`을 identity의 `UserAiUsageCounterPort`(조건부 갱신)로, 나머지 계량기는 `QuotaUsage`(조건부 upsert)를 센다. 한도 오류는 `details: { charged: false, featureQuota }`다. 소유 Context가 세는 한도(응원·콕 찌르기 일간, 친구·카테고리 개수)도 한도 오류에 같은 상세를 싣고, `featureQuota`는 `EntitlementReaderPort.getFeatureQuotaInTransaction`(센 사용량을 넘김)로 만든다. 소유 Context는 자기 작은 포트(`FriendLimitReaderPort`·`CheerLimitReaderPort`·`NudgeLimitReaderPort`·`TodoCategoryLimitReaderPort`)를 두고 모두 `readLimit`·`readLimitInTransaction`·`readFeatureQuotaInTransaction` 세 메서드로 access를 감싼다. 프로세스가 죽어 남은 RESERVED는 `quota-abandoned-refund.v1` 잡(10분 주기)이 이어받기 기준 시간이 지난 것만 돌려준다.

녹음 길이와 횟수는 같은 사용자 잠금에서 읽은 등급을 따른다. 녹음 기능은 원문을 넘기지 않고 한 번의 사용량을 판단하는 순수 함수(`QuotaPerUsePolicy`)를 준다. 원장은 같은 사용자·계량기·키·작업·내용으로 이미 처리 중이거나 확정된 요청만 재판정을 생략한다. 환불한 요청과 내용이 달라진 요청에는 현재 한도를 적용한다. 길이 거절 시점에만 오류에 담을 사용량을 조회한다.

남은 횟수가 0이어도 마지막 승인 요청은 다시 받을 수 있다. 파싱 라우트는 인증·제공 동의·분당 요청 제한을 확인하고, 공급자를 부르기 전에 원장에서 사용량을 예약한다. 키가 없는 출시 앱의 각 요청은 새 요청이다.

요청을 다시 처리할 때는 확정 영수증과 현재 원장의 시도 번호가 일치해야 다시 예약할 수 있다. 이미 다른 요청이 재확정했다면 이전 영수증은 `AI_1314`로 거절한다. 공급자 비용은 횟수와 별도다. 개인 지출 조회가 실패해도 확인된 전역 지출은 중단선 판정에 쓴다.

## 유료 기능 추가

1. `@aido/api/vocabulary`의 `PLAN_CATALOG`(plan-catalog.constants.ts)에 kind(quota·resource·flag·horizon)와 free/premium 값을 추가한다. 출시 앱 /me가 아는 기능만 `PREMIUM_FEATURE_KEYS`·`PREMIUM_FEATURES`에 두고, 새 키는 `PLAN_FEATURE_KEYS`·`PLAN_CATALOG`에만 더해 `GET /v1/entitlements`의 `features`(내 한도)·`plans`(결제 화면의 요금제 비교, `resolvePlanComparisons`)로 내보낸다. 계약의 `featureQuotasShape`·`planComparisonsShape`에도 키를 더한다. 앱만 막는 기능은 `clientOnly`.
2. 서버가 막는 flag면 [feature-grants.errors](../src/modules/access/feature-grants/application/feature-grants.errors.ts)에 기존 ErrorCode를 연결하고 UseCase에서 `assertEntitled`를 호출한다. 리포트와 제안처럼 배치 대상을 고를 때는 `flagAccessCondition`이 같은 카탈로그를 읽고, 생성과 저장 전에는 최신 권한을 다시 확인한다. quota·resource는 `findFeatureLimit`로 한도를 읽고 사용량은 소유 Context가 센다. horizon은 오늘부터 며칠 뒤까지 쓸 수 있는지(일 수)이고 세지 않는다(`used` null). 잠금 뒤 `getHorizonDaysInTransaction`으로 일 수만 읽고, 오늘은 부르는 UseCase가 자기 시간대로 정한다(`CALENDAR_IMPORT`). 기간을 넘긴 오류의 `featureQuota`는 `getFeatureQuotaInTransaction(userId, feature, null)`이다([캘린더 가져오기](todo-imports.md#시간대)).
3. `/me.entitlements` 계약(`premiumEntitlementsSchema`)은 출시 앱 키(`PREMIUM_FEATURE_KEYS`)로 고정하고 새 키를 더하지 않는다. 새 앱은 `GET /v1/entitlements`를 읽는다.
4. 사용량이 있는 quota는 `GetCurrentUser`에 `used`·`resetsAt`을 붙인다. 돈이 드는 횟수는 `QUOTA_METERS`에 계량기를 더하고 `PLAN_CATALOG`의 기능에 `meter`를 지정해 원장으로 센다. resource는 소유 Context가 한도 검사와 같은 개수를 읽는 포트(`MutualFriendReaderPort.countCurrentFriends`·`TodoCategoryCountReaderPort`)를 내보내고 access의 `OwnedFeatureUsageReaderAdapter`가 모아 `GetEntitlementUsageUseCase`(`feature-grants` slice)에 넘긴다.
5. 한도 오류는 기존 ErrorCode와 `details: { charged: false, featureQuota }`를 싣는다. 서버 판단(한도·남은 횟수)은 응답에 실어 앱이 다시 계산하지 않게 한다. 전체 순서는 [새 기능 추가](new-feature.md)다.

## 무료 첫 리포트

`AI_REPORT`는 프리미엄 기능이지만 계정의 첫 리포트 하나는 요금제를 보지 않는다. 예외는 [first-report.domain-service](../src/modules/ai-assistance/ai-reports/domain/first-report.domain-service.ts) 한 곳에 있고 `PLAN_CATALOG`와 횟수 원장은 바꾸지 않는다.

- 만들 수 있는지(`GET /v1/ai/reports/status`의 `firstReport.state`): 리포트가 있으면 `USED`다. 없으면 지난주(월~일, 사용자 시간대)에 할 일이 하나라도 있을 때 `AVAILABLE`, 없을 때 `NO_ACTIVITY`다. 앱은 `AVAILABLE`에서만 만들기 버튼을 보인다. 만들 때 세는 기록과 같은 기간을 `TodoStatsReaderPort.hasActivity`로 본다.
- 만들기(`POST /v1/ai/reports/first`): 저장된 리포트가 없는 계정이면 무료와 프리미엄 모두 지난주 리포트를 만든다. 하나라도 있으면 가장 이른 것을 돌려준다.
- 열기(`GET /v1/ai/reports/{id}`): 가장 이른 리포트만 프리미엄이 아니어도 열린다. 구독이 끝난 사람도 같다. 목록과 다른 리포트는 프리미엄이다.
- 실패하면 저장하지 않아 기회가 남는다. 지난주에 할 일이 없으면 `AI_1319`다. 통계로 채운 글은 주간·월간 작업만 저장한다.
- 앱 2.0.0부터다. 그보다 낮은 앱은 모두 `AI_1308`이다([호환](../../../docs/conventions/compatibility.md)).

## 받은 자리(grant)와 충전 확장 지점

초대 보상 등으로 받은 자리는 `FeatureGrant`(DB 테이블·enum 이름은 `ResourceBonus`·`ResourceType`)로 저장하고, 기능별 합계(`FeatureGrants`)를 `resolveFeatureLimit` 한 곳에서 요금제 한도에 더한다. 무제한(null) 한도는 무제한으로 두고, 0 이하 행은 reader와 도메인 둘 다 더하지 않는다. 지급은 1 이상의 정수만 받는다(`FeatureGrant.create`). 같은 출처 키는 저장소가 찾아 복원한 지급(`findBySourceKey`)이 있으면 `duplicate`다. 자리를 줄 수 있는 기능은 `@aido/api/vocabulary`의 `GRANTABLE_FEATURE_KEYS`(resource 기능만, DB enum `ResourceType`과 같은 튜플)이고, 기능을 더하면 enum 값을 추가하는 마이그레이션만 생긴다. 받은 자리는 만료되지 않는다.

횟수를 사서 채우는 충전(quota top-up)을 더할 때는 이 grant와 따로 둔다. 기간 창(KST 월·사용자 하루)에 묶인 지급이라 만료 시각이나 기간 키를 가진 지급 행을 더하고, `resolveQuotaLimit`의 집행 한도에 그 창의 합계를 더하는 한 곳만 고친다. 결제 확인은 billing이 하고 access는 `FeatureGranterPort`와 같은 모양의 문으로 지급만 받는다.

## 역할 변경

역할(USER·ADMIN)을 바꾸는 API는 없다. 잠금 안의 쓰기 판단(`canInTransaction`·`findFeatureLimitInTransaction`·원장 예약)과 `GET /v1/entitlements`는 캐시 없이 읽어 바로 새 역할을 따르고, 캐시를 읽는 판단(`can`·`findFeatureLimit`·`getEntitlements`)과 /me는 캐시가 남는 동안 이전 역할을 쓴다. 운영자가 DB에서 `User.role`을 바꾼 뒤:

1. 그 사용자의 권한 캐시 `aido:v1:subscription:status:v2:{userId}`(10분)와 프로필 캐시 `aido:v1:auth:user-profile:{userId}`(5분)를 지운다. `CACHE_TYPE=redis`면 두 키를 `DEL`하고, 운영 기본값 memory는 밖에서 지울 수 없으니 10분을 기다린다(API 재시작은 모든 캐시를 비운다).
2. ADMIN 가드는 access token의 role claim을 본다. refresh는 DB의 현재 `User.role`을 다시 읽어 새 토큰에 넣으므로, 새 역할은 이미 받은 access token이 끝나는 `JWT_EXPIRES_IN`(기본값·운영 예시 15분) 안에 적용된다. 사용자 행이 없거나 조회가 실패하면 갱신을 막지 않고 claim의 역할로 발급하며 `identity.session.refresh-role.fallback`(warn)을 남긴다. ADMIN을 급히 내릴 때는 그 사용자의 세션도 모두 끊는다. 다른 사용자의 세션을 끊는 API는 없으니 전체 로그아웃(`revokeAllByUserId`)과 같은 갱신을 DB에서 실행한다: `UPDATE "Session" SET "revokedAt" = now() AT TIME ZONE 'UTC', "revokedReason" = 'USER_LOGOUT_ALL', "updatedAt" = now() AT TIME ZONE 'UTC' WHERE "userId" = '<userId>' AND "revokedAt" IS NULL`. 그 뒤 refresh는 SESSION_0703으로 거절되고, 이미 받은 access token도 세션 캐시 `aido:v1:auth:session:{sessionId}`(30초)가 지나면 거절된다.

## 다운그레이드

다운그레이드는 데이터를 지우지 않는다. 한도를 넘긴 카테고리·친구는 그대로 두고 새로 만들기만 막는다(`CreateTodoCategoryUseCase`·`SendFriendRequestUseCase`의 `count >= limit`). 사용량은 창(일·월) 단위로 계속 세고 한도만 바뀌므로, 이번 달 무료 한도보다 많이 쓴 뒤 만료되면 다음 초기화까지 AI 할 일 만들기가 막힌다. 창 중간에 구독하면 바로 무제한으로 보인다(집행은 `fairUse.premium`).

## 만료 타임라인 (UTC instant)

| 시점                                        | 판단                                                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 보상 기간 `endsAt`                          | 이 시각부터 프리미엄 아님(24시간 = 1일, UTC 달력). 쌓아 둔 다음 기간은 앞 기간 끝에 빈틈 없이 이어진다                                      |
| 스토어 `expiresAt`(자동 갱신 중)            | 갱신 웹훅을 기다리며 3시간(`STORE_RENEWAL_GRACE_MS`)까지 프리미엄. 그 뒤 쌓아 둔 보상이 시작된다                                            |
| 스토어 `expiresAt`(취소함)                  | 이 시각에 끝난다                                                                                                                            |
| 스토어 결제 유예 `gracePeriodEndsAt`        | 결제 실패(BILLING_ISSUE) 뒤 스토어가 재시도하는 동안(최대 16·30일) 취소 상태여도 이 시각까지 프리미엄. 규칙은 `storeEntitlementEndsAt` 하나 |
| 경계 직후 요청                              | Access 캐시는 기한을 함께 저장해 TTL 안에서도 경계를 넘기지 않고, /me 프로필 캐시 TTL은 다음 경계까지로 줄인다                              |
| 정리 작업(`premium-grant-sweep`, 10분 주기) | 끝난 보상을 닫고, 만료 웹훅을 잃어 ACTIVE로 남은 projection을 다시 계산해 FREE로 저장한다. 그 전에도 판단은 위 규칙을 따른다                |

## 포트와 진입점

다른 Context는 `access-feature-grants.public`의 `EntitlementReaderPort`·`EntitlementCacheInvalidatorPort`·`FeatureGranterPort`와 `access-quota-charges.public`의 `QuotaLedgerPort`를 주입받는다. Nest는 `AccessFeatureGrantsQueriesModule`·`AccessQuotaChargesModule`을 직접 조립한다. `GET /v1/entitlements`는 social·planning의 사용량을 읽어야 해서 기능 Module에 두고 다른 Context에는 조회 Module만 연다.
