# GA 콘솔 설정

GA4 콘솔(키 이벤트, 커스텀 측정기준·측정항목, 잠재고객, 퍼널, 보고서, 보관, 내부 트래픽)을 바꿀 때 읽는다. 무엇을 보고 결정하는지는 [측정 계획](./analytics-measurement-plan.md), 이벤트 이름·파라미터는 [이벤트 카탈로그](../src/shared/analytics/schemas/analytics-event.schema.ts)가 원본이다.

## 운영할 때 보는 순서

1. [서비스 현황](https://analytics.google.com/analytics/web/#/a380211368p519461006/reports/reportinghub)에서 활성 사용자 추이, 유지율, 유입, 앱 버전과 플랫폼을 본다. 전체 속성이라 랜딩과 개발 앱이 포함된다. 키 이벤트 합계는 가입자 수도 구매자 수도 아니다.
2. 보고서 → 아이두 운영 → 핵심 퍼널에서 운영 앱의 이탈 단계를 본다. 필터는 `Stream name`이 정확히 `Aido`인 두 앱이다. 접두어로 거르면 개발 앱과 랜딩까지 들어온다.
3. [Aido 핵심 퍼널](https://analytics.google.com/analytics/web/#/analysis/a380211368p519461006/edit/1TqHaYhvTa-ecvpsHjSXLw)은 소유자의 탐색이다. '행동' 탭에서 사용자 수와 발생 횟수를 나란히 보고 '완료' 탭에서 플랫폼별 체크와 취소를 구분한다. 전날까지 같은 길이의 기간을 비교하고, 출시 효과는 앱 버전으로 나눈다.

## (a) 키 이벤트와 매출

- 앱 행동은 `auth_signup`, `activation_completed`, `invite_link_shared`, `invite_redeemed`를 개별 이벤트로 본다. 랜딩의 `download_click`은 스토어 이동이다.
- 매출은 RevenueCat의 `purchase`, 체험은 `rc_trial_start`를 쓴다. `in_app_purchase`와 `subscription_started`를 더하지 않는다. 연동 이벤트가 없으면 RevenueCat과 대조하기 전까지 실매출을 판단하지 않는다.

## (b) 커스텀 측정기준

**사용자 범위**

| 사용자 속성           | 표시 이름     |
| --------------------- | ------------- |
| `is_premium`          | 프리미엄 여부 |
| `subscription_status` | 구독 상태     |
| `premium_source`      | 프리미엄 출처 |

**앱 이벤트 범위**

| 파라미터         | 표시 이름       | 주로 쓰는 이벤트                                                                                        |
| ---------------- | --------------- | ------------------------------------------------------------------------------------------------------- |
| `method`         | 인증 방식       | auth_signup, auth_login                                                                                 |
| `creation_entry` | 할 일 생성 경로 | todo_created                                                                                            |
| `source`         | 유입 출처       | todo_created, feature_hub_*, invite_link_opened 등                                                      |
| `is_completed`   | 완료 여부       | todo_completed                                                                                          |
| `is_recurring`   | 반복 여부       | todo_created                                                                                            |
| `visibility`     | 공개 범위       | todo_created                                                                                            |
| `feature`        | 기능            | premium_gate_shown, feature_card_cta, feature_action_success                                            |
| `campaign_id`    | 캠페인          | feature_hub_*, feature_card_cta, feature_action_success                                                 |
| `entry`          | 초대 진입점     | invite_entry_tapped                                                                                     |
| `channel`        | 공유 채널       | invite_link_shared                                                                                      |
| `mode`           | 음성 입력 방식  | voice_capture_started, voice_capture_finished                                                           |
| `status`         | 권한 상태       | voice_permission_requested, push_permission_requested, todo_import_permission_requested                 |
| `outcome`        | 처리 결과       | voice_capture_finished, todo_reminder_action_tapped, invite_redeemed                                    |
| `reason`         | 사유            | invite_redeem_failed, weather_*, session_expired                                                        |
| `action`         | 동작            | ai_suggestion_acted, push_notification_opened                                                           |
| `type`           | 알림 유형       | push_notification_opened, notification_center_opened                                                    |
| `campaign_key`   | 푸시 캠페인     | push_notification_opened                                                                                |
| `variant_id`     | 실험 변형       | push_notification_opened                                                                                |
| `purpose`        | 알림 목적       | push_notification_opened                                                                                |
| `app_state`      | 탭할 때 앱 상태 | push_notification_opened                                                                                |
| `setting`        | 설정 항목       | settings_changed                                                                                        |
| `result`         | 권한 결과       | weather_location_permission_result                                                                      |
| `severity`       | 특보 등급       | weather_alert_opened                                                                                    |
| `product_id`     | 상품 ID         | subscription_started (RC `purchase`의 상품 파라미터명은 확인 후 추가)                                   |
| `presentation`   | 안내 모양       | premium_gate_shown, premium_gate_cta_tapped                                                             |
| `plan_type`      | 요금제 종류     | paywall_plan_selected, trial_timeline_viewed, subscription_started, purchase_cancelled, purchase_failed |
| `is_trial`       | 체험 제안 여부  | paywall_plan_selected, subscription_started, purchase_cancelled, purchase_failed                        |

등록하지 않음: `*_id`(엔터티 id), `field`, `value`, `color`, `week_label`, `query_length_bucket`·`hint`·`trigger`·`screen_name`·`view`·`is_renewal`·`category`(필요하면 추가).

## (c) 커스텀 측정항목

| 파라미터            | 표시 이름          | 단위 | 용도                                                                          |
| ------------------- | ------------------ | ---- | ----------------------------------------------------------------------------- |
| `moved_count`       | 날씨 옮긴 할 일 수 | 표준 | 날씨 옮기기 효과                                                              |
| `todo_count`        | 대상 할 일 수      | 표준 | 이벤트별로 구분. voice_plan_applied는 저장 수, voice_plan_generated는 제안 수 |
| `days_since_signup` | 가입 후 경과일     | 표준 | 활성화 소요일 평균                                                            |

## (c-1) 댓글 측정기준·측정항목

| 파라미터       | 범위     | 표시 이름      | 값                            | 이벤트                                     |
| -------------- | -------- | -------------- | ----------------------------- | ------------------------------------------ |
| `is_reply`     | 측정기준 | 답글 여부      | `true`·`false`                | todo_comment_created, todo_comment_deleted |
| `via`          | 측정기준 | 좋아요 방식    | `button`·`double_tap`         | todo_comment_liked                         |
| `is_liked`     | 측정기준 | 좋아요 상태    | `true`·`false`                | todo_comment_liked                         |
| `target`       | 측정기준 | 답글 대상      | `comment`·`reply`             | todo_comment_reply_started                 |
| `kind`         | 측정기준 | 안내 종류      | `double_tap`                  | todo_comment_hint_dismissed                |
| `reason`       | 측정기준 | 사유(기존)     | `close`·`used`                | todo_comment_hint_dismissed                |
| `sort`         | 측정기준 | 댓글 정렬      | `LATEST`·`POPULAR`            | todo_comment_sorted                        |
| `chain_size`   | 측정항목 | 이어 쓴 글 수  | 1~5 (표준)                    | todo_comment_created                       |
| `loaded_count` | 측정항목 | 불러온 답글 수 | 페이지 도착 뒤 실제 수 (표준) | todo_comment_replies_expanded              |

## (d) 잠재고객 설계안

| 이름             | 조건                                                                              | 용도                    |
| ---------------- | --------------------------------------------------------------------------------- | ----------------------- |
| 프리미엄(스토어) | `premium_source = store`                                                          | 유료 사용자 행동 비교   |
| 활성화 사용자    | `activation_completed` 1회 이상 (멤버십 540일)                                    | 활성 vs 비활성 리텐션   |
| 미활성 신규      | 최근 7일 `first_open` AND NOT `activation_completed`                              | 온보딩 개선 타깃        |
| 게이트 경험 무료 | `premium_gate_shown` ≥2회 (최근 14일) AND `is_premium = false`                    | 페이월 메시지 실험 대상 |
| 이탈 위험 유료   | `rc_cancellation` 또는 `rc_billing_issue` (최근 30일) AND NOT `rc_uncancellation` | 이탈 방지               |
| 휴면 위험        | 지난 30일 활성 AND 최근 7일 `todo_completed` 없음 (시퀀스/제외 조건)              | 윈백 효과 비교          |
| 날씨 사용자      | `weather_opened` 또는 `weather_reschedule_applied` (최근 30일)                    | 날씨 리텐션 영향        |

## (e) 운영 앱 퍼널

선택한 기간에 첫 단계부터 순서대로 진행한 사용자 수다. 각 단계 사이에 다른 행동이 있어도 된다. 같은 세션이나 같은 녹음 한 건을 보장하지 않는다. 탐색을 바꾸면 보고서 라이브러리에 저장한 사본의 조건도 따로 확인한다.

| 보고서                    | 순서와 조건                                                                                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 첫 실행과 활성화       | `first_open` → `auth_signup` → `todo_created` 또는 `voice_plan_applied` → `activation_completed`                                                                                                     |
| 02 음성으로 할 일 저장    | `voice_capture_started` → `voice_capture_finished` 중 `outcome = completed` → `voice_plan_generated` → `voice_plan_applied`. 생성과 저장은 모두 `source`가 `quick_voice` 또는 `voice_note`여야 한다. |
| 03 프리미엄 전환          | `premium_gate_shown` → `premium_gate_cta_tapped` → `paywall_viewed` → `rc_trial_start` 또는 `purchase`. 처음 노출된 기능별로 본다.                                                                   |
| 04 초대 링크 공유         | `invite_entry_tapped` → `invite_link_shared`                                                                                                                                                         |
| 05 초대 링크에서 등록까지 | `invite_link_opened` → `invite_redeemed`. 이미 로그인한 사람도 포함한다. 공유자와 수신자는 따로 센다.                                                                                                |
| 06 새 기능 발견           | `feature_hub_impression` → `feature_card_cta` → `feature_action_success`                                                                                                                             |

- [활성화 기록](../src/features/device/activation/services/activation.service.ts)은 가입 7일 안에 이 기기에서 할 일을 만들고 완료하면 남긴다. 첫 실행 기준 비율과 가입 기준 비율은 분모가 다르다. 가입 직후 7일이 지나지 않은 집단은 이후에도 활성화될 수 있다.
- `todo_completed`는 완료와 취소에 모두 발생한다. `is_completed` 문자열이 `true`인 행만 완료로 집계하고 `false`는 취소, `(not set)`은 미분류로 둔다. [Firebase 어댑터](../src/shared/infra/analytics/firebase-analytics.ts)는 불리언을 문자열로 변환하고 개수는 숫자로 보낸다.
- 탐색의 날씨 탭에서는 `weather_opened` 뒤 위치 권한 허용(`weather_location_permission_result`의 `result = granted`)과 시간 옮기기(`weather_reschedule_opened` → `weather_reschedule_applied`)를 따로 본다. 옮기기는 중간 진입을 허용하므로 첫 단계 대비 비율을 전환율로 쓰지 않는다.

## (g) 데이터 보관

관리 → 데이터 설정 → 데이터 보관: 이벤트 데이터 14개월, "새 활동 시 사용자 데이터 재설정" 켬. 무료 속성 최대치다. 장기 비교가 필요하면 BigQuery 내보내기를 연결한다.

## (h) 개발·내부 트래픽 제외

같은 속성 `aido-997b5`에 운영·개발·프리뷰 스트림을 쓴다(`app.config.ts`의 `GoogleService-Info*.plist`). GA4 데이터 필터는 스트림 단위 제외를 지원하지 않는다.

| 단계 | 방법                                                                                                             | 효과                                                  |
| ---- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 코드 | [개발·프리뷰 트래픽 표시](observability.md#측정-규칙)에 따라 자동 수집 이벤트에 `traffic_type=internal`을 붙인다 | 설정 전에 발생한 `first_open`은 제외되지 않을 수 있다 |
| 콘솔 | 데이터 필터 "내부 트래픽"(값 `internal`)을 테스트 → 활성. 수집 시점에 영구 제외되고 소급은 안 된다               | 속성 전체 정리                                        |
| 콘솔 | 데이터 필터 "개발자 트래픽" 활성(DebugView `debug_mode` 이벤트 제외)                                             | 디버그 세션 제외                                      |
| 장기 | 개발·프리뷰를 별도 Firebase 프로젝트로 분리                                                                      | 가장 깨끗. RC 샌드박스도 격리                         |
