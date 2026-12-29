# 푸시 알림 운영 기준

발송 정책·동의·일정·알림 종류별 계약·문구를 확인할 때 읽는다. delivery·receipt·기기·큐는 [푸시 발송](push-delivery.md)에 있다. 코드는 `src/modules/notification`이다. 시각은 별도 표기가 없으면 모두 **사용자 IANA 타임존의 로컬 시각**이다.

## 공통 발송 조건

서버 발송에는 활성 토큰(지금 채널은 Expo뿐)과 `pushEnabled=true`가 필요하다. 사용자의 활성 기기 모두로 보내고, 같은 알림의 재전송은 한 기기에 한 번만 보이며, 1.17.0 이상 앱 기기에는 아이콘 배지로 안 읽은 수를 싣는다([배지와 중복 배너](push-delivery.md#배지와-중복-배너)). OS 알림 권한과 실제 기기 도착은 서버 ticket/receipt만으로 보장하지 못한다. 알림 레코드 생성과 실제 푸시 전송은 분리되어 있으므로, 푸시가 차단돼도 앱 안 알림함 기록은 남을 수 있다.

| 정책             | 기준                                                                                                                                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 일반 빈도 제한   | 사용자당 최근 1시간 최대 15회. 사용자가 시각을 정한 `TODO_REMINDER`(기본·맞춤 알림, 반복 멈춤 안내)는 막지도 세지도 않는다(`isGeneralRateLimitExemptNotification`). 광고성·소셜은 그대로 센다                                                                                                                     |
| 참여 유도 제한   | 로컬 날짜 기준 하루 최대 2회, 발송 사이 최소 4시간                                                                                                                                                                                                                                                                |
| 참여 유도 대상   | `purpose=ENGAGEMENT` 또는 `WINBACK`, `SOCIAL_DIGEST`, `NUDGE_SUGGEST`, `LUNCH_NUDGE`, `STREAK_AT_RISK`, `INVITE_QUALIFY_REMINDER`                                                                                                                                                                                 |
| 광고성 푸시 동의 | 참여 유도 대상은 `marketingPushAgreedAt`이 있어야 함                                                                                                                                                                                                                                                              |
| 광고성 푸시 표기 | 참여 유도 대상의 푸시는 제목 앞 "(광고) "(en "(Ad) ")와 본문 끝 줄 "수신 거부: 설정 > 알림"을 붙인다. 알림함 기록은 원래 문구다(`marketing-push-label.messages.ts`, `PushNotificationPayloadMapper`)                                                                                                              |
| AI 제안·리포트   | `aiPushEnabled=false`면 `AI_SUGGESTION`·`WEEKLY_REPORT`·`MONTHLY_REPORT` 푸시만 `AI_PUSH_DISABLED`로 건너뛴다(`isAiPushDisabled`, `pushEnabled` 다음·일반 한도 예약 전). 알림함 기록은 남는다                                                                                                                     |
| 야간 시간        | 21:00 이상 08:00 미만                                                                                                                                                                                                                                                                                             |
| 야간 참여 유도   | 동의 여부와 관계없이 발송하지 않음. 21:00까지 1분 미만이면 보내지 않고, 보낸 푸시도 받는 사람 21:00에 공급자 보관이 끝난다([보관 시간](push-delivery.md#deliveryreceipt))                                                                                                                                         |
| 야간 일반 푸시   | `nightPushEnabled=true`일 때 발송                                                                                                                                                                                                                                                                                 |
| 야간 예외        | 사용자가 시각을 정한 `TODO_REMINDER`(할 일 시작 전 예약), `MORNING_REMINDER`·`EVENING_REMINDER`(프리미엄이 고른 시각, 무료 08:00·19:00은 야간 밖), `WEATHER_MORNING`, `WEATHER_EVENING`, 방금 맡긴 일의 결과인 `VOICE_NOTE_DIGEST_READY`. `nightPushEnabled=false`여도 보낸다. 광고성·소셜·재방문은 예외가 아니다 |
| Redis 장애       | fail-open. 비정상 배치 결과도 타입 검증 후 전체 허용                                                                                                                                                                                                                                                              |

기본 제한 저장소는 PostgreSQL이다. Redis backend를 선택한 경우 배치는 하나의 Lua 실행으로 입력 순서대로 예약하고 장애 때는 fail-open이다. 동일 dispatch retry는 reservation을 재사용하고, 저장소 선택과 새 delivery attempt를 혼동하지 않는다.

## 자동 발송 일정과 대상

| 시각/트리거                                                 | 알림                       |      무료 | 프리미엄·관리자 | 주요 조건                                                                                                                                                                                                                                  |
| ----------------------------------------------------------- | -------------------------- | --------: | --------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [할 일 시작 전](todo-floating-time.md#지난-단계는-건너뛴다) | `TODO_REMINDER`            |         O |               O | 활성·미완료 할 일, 회차(날짜 + 벽시계)와 단계마다 한 번([규칙](todo-floating-time.md#알림-중복-방지)). 지난 단계는 건너뜀. 15분 넘게 늦거나 할 일 시각이 지나면 보내지 않음. 반복 회차는 소유자가 휴면이면 발송 시점에 건너뜀              |
| 기본 07:00, 사용자 설정 가능                                | `WEATHER_MORNING`          |         O |               O | 날씨 알림 사용, 마지막 활동 뒤 30일까지. v2 리포트 + 오늘 할 일(아래 날씨 알림). 위치가 없으면 위치 안내(30일에 한 번)                                                                                                                     |
| 08:00                                                       | `MORNING_REMINDER`         |         O |               - | [유저 상태](reminder-audience.md#유저-상태)에 따라 하루 1회([아침·저녁 갈래](reminder-audience.md#아침저녁-갈래))                                                                                                                          |
| 사용자 설정 오전 시각                                       | `MORNING_REMINDER`         |         - |               O | 시간·분 커스텀, 하루 1회. 상태와 갈래는 무료와 같다                                                                                                                                                                                        |
| 가입일 +2시간                                               | Retention V2 D0            | 실험 대상 |       실험 대상 | treatment 사용자, 야간이면 다음 허용 시각으로 이월                                                                                                                                                                                         |
| 10:30                                                       | 온보딩 / Retention V2      |         O |               O | legacy D0·D1·D2·D3·D5·D7 또는 treatment D1·D3·D7. legacy 온보딩은 이미 한 일(첫 할 일·첫 완료·친구)을 권하지 않는다(`decideOnboardingGuide`). 사용법 안내라 `SCHEDULED_SERVICE`이고 광고성 동의 없이 받는다. Retention V2는 `ENGAGEMENT`다 |
| 매시 정각(현지 낮)                                          | 광고성 동의 재확인         |         O |               O | 광고성 수신 동의(이메일·앱 푸시 중 이른 쪽) 또는 마지막 재확인이 2년 지난 활성 사용자에게 `SYSTEM_NOTICE`(거래) 1회. 현지 야간이면 다음 낮 실행으로(아래)                                                                                  |
| 월요일 11:30                                                | `WEEKLY_ACHIEVEMENT`       |         O |               - | 지난주 완료 1개 이상. 성취 기록은 모든 사용자에게 저장. 지난주 기록으로 새 고양이 배지를 받았고 마지막으로 쓴 앱이 2.0.0 이상이면(`supportsCatBadges`) 본문이 배지를 말한다                                                                |
| 월요일 11:30                                                | `WEEKLY_REPORT`            |         - |               O | 지난주 활동이 있을 때                                                                                                                                                                                                                      |
| 매월 1일 11:30                                              | `MONTHLY_REPORT`           |         - |               O | 지난달 활동이 있을 때. 같은 날 주간 리포트를 대체                                                                                                                                                                                          |
| 12:30                                                       | `LUNCH_NUDGE`              |         O |               O | 쓰는 중이고 오늘 아직 앱을 열지 않았으며, 오늘 할 일은 있으나 완료가 0개                                                                                                                                                                   |
| 15:00                                                       | `NUDGE_SUGGEST`            |         O |               O | 2~7일 비활성 맞팔 친구, 같은 친구는 ISO 주(월요일 시작)에 1회(그 주 `NUDGE_SUGGEST` 알림 행으로 판단)                                                                                                                                      |
| 16:00                                                       | `WINBACK`                  |         O |               O | 마지막 활동 뒤 14일·30일, 쉬는 동안 단계마다 1회(마지막 활동 뒤 같은 단계 `WINBACK` 알림 행으로 판단, 배포에 영향 없음). 14일째를 놓쳤으면 29일까지 14일 단계를 보낸다                                                                     |
| 기본 17:30, 사용자 설정 가능                                | `WEATHER_EVENING`          |         O |               O | 내일 비·눈 시작과 쌀쌀함(v2 리포트), 마지막 활동 뒤 30일까지. 위치가 없으면 위치 안내(30일에 한 번)                                                                                                                                        |
| 19:00                                                       | `EVENING_REMINDER`         |         O |               - | 오늘 할 일이 있는 쉬는 중이 아닌 사용자, 하루 1회([아침·저녁 갈래](reminder-audience.md#아침저녁-갈래))                                                                                                                                    |
| 사용자 설정 오후 시각                                       | `EVENING_REMINDER`         |         - |               O | 시간·분 커스텀, 하루 1회. 상태와 갈래는 무료와 같다                                                                                                                                                                                        |
| 20:15                                                       | `STREAK_AT_RISK`           |         O |               O | 유효 스트릭 3일 이상이며 오늘 미완료. 그날 저녁 알림이 연속 기록을 말했으면 보내지 않는다                                                                                                                                                  |
| 10분 주기(UTC)                                              | `PREMIUM_GRANT_ENDING`     |         O |               O | 스토어 구독 없이 보상 기간만으로 프리미엄인 마지막 기간이 24시간 안에 끝날 때 기간마다 1회. 야간이면 다음 허용 시각 실행으로 미룬다                                                                                                        |
| 10분 주기(UTC)                                              | `PREMIUM_TRIAL_ENDING`     |         - |               O | 스토어 무료 체험(`periodType=TRIAL`)이 3일 안에 끝날 때 체인마다 1회. 시작할 때 이미 3일 이하였으면 보내지 않는다. 야간이면 다음 허용 시각 실행으로 미룬다(아래)                                                                           |
| 10분 주기(UTC)                                              | `PREMIUM_RENEWAL_UPCOMING` |         - |               O | 연간으로 자동 갱신될(`nextProductId ?? productId`가 연간) ACTIVE·NORMAL 구독이 7일 안에 결제될 때 기간마다 1회. 월간·모르는 상품은 보내지 않는다. 야간이면 다음 허용 시각 실행으로 미룬다(아래)                                            |
| 저녁 리마인더 +90분                                         | `SOCIAL_DIGEST`            |         O |               O | 직전 저녁 리마인더 알림 생성 대상 중 본인 미완료 + 완료 친구 존재. 같은 날 스트릭 위기 수신자는 제외                                                                                                                                       |
| 18:00 (초대받은 사람 시간대)                                | `INVITE_QUALIFY_REMINDER`  |         O |               O | 초대 정비 작업(03:30 KST)이 예약. JOINED·할 일을 끝낸 날 1일·마감 3일 안·초대한 사람 보상 있음일 때 수락마다 1회(아래)                                                                                                                     |

매일 알림을 누구에게 보내고 어떤 문구를 고르는지는 [알림 대상과 갈래](reminder-audience.md)에 있다. 월간 리포트와 주간 리포트는 같은 11:30 슬롯에서 동시에 보내지 않는다. 무료 주간 달성 요약은 프리미엄 리포트와 대상이 다르므로 별도로 집계한다. 일일 스케줄은 `notificationDate`나 pg-boss `singletonKey`로 중복 생성·예약을 제한한다.

AI 제안 분석은 매시 정각 dispatch가 사용자 현지 09시대(따라잡기 12시 전까지)인 사용자만 등록하고(`AI_SUGGESTION`은 구독한 서비스의 결과라 광고성 동의 없이 보내는 서비스 알림이다. 야간 21~08시 수신을 끈 사용자에게도 닿고 08:00 기본 아침 알림과 겹치지 않게 한다), 같은 사용자의 같은 현지 날짜는 한 번만 분석한다(`suggestion_<userId>_<현지 날짜>` 키). 배포로 빠진 실행은 한 번만 보정한다(`missed: "once"`). 대상은 활성·미삭제 프리미엄과 관리자(`premiumAccessCondition`)이며 최근 14일에 반복이 아닌 할 일 기록이 있어야 한다. 분석 시작과 저장 transaction에서 `canInTransaction(userId, "AI_SUGGESTION")`으로 권한을 다시 확인하고, 실제 저장한 제안이 있을 때만 `AI_SUGGESTION`을 발행한다. 제안은 기록 기반 반복 설정·시작 단계 재시도·보완 제안을 포함한다. AI 할 일 만들기의 월간 횟수와 제안·리포트의 premium 권한 검사는 별도 정책이다.

사용자가 앱에서 지금 분석 받기로 요청한 분석(`trigger = ON_DEMAND`)은 결과를 앱 안에서 기다리므로 제안을 만들어도 `AI_SUGGESTION` 푸시·알림함 항목을 만들지 않는다. 발행은 아침 배치(`SCHEDULED`)가 제안을 만든 때(`SUGGESTIONS_CREATED`)만이다([AI](ai.md#제안-분석-실행과-지금-받기)).

이 권한 검사는 푸시 동의를 대신하지 않는다. AI 제안은 주간·월간 AI 리포트와 같은 `purpose=SCHEDULED_SERVICE`라 광고성 표기·광고성 동의·참여 유도 하루 한도를 받지 않고, 푸시 켜짐·야간 수신 설정·일반 발송 한도 같은 공통 발송 조건만 적용한다. 주간·월간 AI 리포트는 premium 권한 대상의 서비스 알림이며 위 일정의 활동 조건을 따른다.

## 알림 타입별 계약

`목적`이 `참여`인 항목만 광고성 푸시 동의와 참여 유도 일일 한도를 적용한다. `서비스`와 `거래`는 일반 시간당 한도와 야간 설정을 적용한다(위 야간 예외는 빼고, `TODO_REMINDER`는 시간당 한도도 빼고).

목적 분류 근거: 정보통신망법 제50조는 영리목적 광고성 정보에 명시적 사전 동의를, 21~08시에는 별도 동의를 요구한다. 「불법스팸 방지를 위한 정보통신망법 안내서」(방송미디어통신위원회·KISA, KISA-GD-2025-0037, 2025.12) 11쪽은 계약·거래 관계로 반드시 전할 정보를 광고성의 예외로 보고, 51쪽 Q&A 01-05는 돈을 내고 받는 정보 제공을 계약에 따른 서비스로 본다. 그래서 프리미엄이 구독한 AI 제안·주간·월간 리포트의 도착 알림은 `서비스`다. 같은 11쪽은 광고가 부수적으로 섞이면 전체를 광고로 보므로 이 문구에 할인·업그레이드 권유를 넣지 않는다. Apple App Review Guidelines 4.5.4와 HIG(Managing notifications)는 광고성 푸시의 명시적 동의와 앱 안 설정을, Android 알림 채널 가이드는 종류마다 채널을 권한다. 서비스 알림도 사용자가 종류별로 끌 수 있게 `aiPushEnabled`를 둔다. Android 채널은 `default` 하나다.
리마인드 알림 버튼(완료·10분 뒤 다시, `categoryId: TODO_REMINDER`, `isActionableTodoReminderStage`가 판정한 기본·맞춤·다시 알림에만 붙고 반복 알림 멈춤 안내에는 없다)과 다시 알림(`POST /v1/todo-reminders/{todoId}/snoozes`, 누른 알림마다 한 번)은 동의를 더 받지 않는다. 사용자가 정한 할 일의 서비스 알림을 사용자가 버튼으로 직접 다시 청한 것이라 광고성 정보가 아니기 때문이다. 그래서 같은 `TODO_REMINDER`·`SCHEDULED_SERVICE`로 보내 푸시 켜짐·기기 권한·야간 예외를 그대로 따르고 광고 표기·`MARKETING` 카테고리를 붙이지 않는다. 푸시 보관은 울릴 시각 + 15분까지다([보관 시간](push-delivery.md)). 보낼 때 완료·삭제를 다시 보고 15분 넘게 늦으면 버린다.

| 타입                       | 발생 조건/생성 주체                                                                      | 목적         | 기본 이동                              |
| -------------------------- | ---------------------------------------------------------------------------------------- | ------------ | -------------------------------------- |
| `FOLLOW_NEW`               | 친구 신청 수신                                                                           | 거래         | 친구 신청 목록                         |
| `FOLLOW_ACCEPTED`          | 친구 성립. 수락이나 초대 입력을 한 사람이 아닌 상대에게만 보낸다                         | 거래         | 친구 피드, ID가 없으면 친구 목록       |
| `NUDGE_RECEIVED`           | 친구의 콕 또는 할 일 생성 리마인드 콕                                                    | 거래         | 친구 피드                              |
| `NUDGE_REPLIED`            | 보낸 콕에 친구가 답함 (1.11.0+)                                                          | 거래         | `navigation.kind=NUDGE`                |
| `NUDGE_THANKED`            | 콕을 받은 친구가 할 일을 끝내고 고마워함 (1.11.0+)                                       | 거래         | `navigation.kind=NUDGE`                |
| `CHEER_RECEIVED`           | 친구 응원 수신                                                                           | 거래         | 친구 피드                              |
| `DAILY_COMPLETE`           | 오늘 할 일 전체 완료                                                                     | 거래         | 피드                                   |
| `FRIEND_COMPLETED`         | 친구의 오늘 할 일 전체 완료                                                              | 거래         | 친구 피드                              |
| `TODO_REMINDER`            | 할 일별 미리 알림 작업                                                                   | 서비스       | 피드 (`todoId` 유지)                   |
| `TODO_SHARED`              | 할 일 공유                                                                               | 거래         | 피드 (`todoId` 유지)                   |
| `MORNING_REMINDER`         | 아침 자동 스케줄                                                                         | 서비스       | 피드                                   |
| `EVENING_REMINDER`         | 저녁 자동 스케줄                                                                         | 서비스       | 피드                                   |
| `WEEKLY_ACHIEVEMENT`       | 무료 사용자 주간 성취                                                                    | 서비스       | 성취 화면                              |
| `WEEKLY_REPORT`            | 프리미엄·관리자 주간 리포트                                                              | 서비스       | 리포트 화면                            |
| `MONTHLY_REPORT`           | 프리미엄·관리자 월간 리포트                                                              | 서비스       | 리포트 화면                            |
| `AI_SUGGESTION`            | 기록 기반 할 일 제안                                                                     | 서비스       | 제안 화면                              |
| `SYSTEM_NOTICE`            | 온보딩, 결제, 리텐션, 운영 공지                                                          | 생성 시 지정 | `DEEP_LINK` url 앱 경로(아래 표)       |
| `ADMIN_BROADCAST`          | 관리자 전체·조건 발송                                                                    | 생성 시 지정 | 명시적 action, 없으면 이동 안 함       |
| `ADMIN_TARGETED`           | 관리자 특정 사용자 발송                                                                  | 생성 시 지정 | 명시적 action, 없으면 이동 안 함       |
| `WINBACK`                  | 쉬는 중 14일·30일                                                                        | 참여         | 피드                                   |
| `SOCIAL_DIGEST`            | 친구 완료 활동 요약                                                                      | 참여         | 피드                                   |
| `NUDGE_SUGGEST`            | 비활성 맞팔 친구 감지                                                                    | 참여         | 친구 피드, ID가 없으면 피드            |
| `LUNCH_NUDGE`              | 쓰는 중이고 점심까지 완료 0개                                                            | 참여         | 피드                                   |
| `STREAK_AT_RISK`           | 스트릭 3일 이상 + 오늘 미완료                                                            | 참여         | 피드                                   |
| `WEATHER_MORNING`          | 오늘 할 일과 겹친 날씨·오늘 날씨 또는 위치 설정 안내                                     | 서비스       | 날씨 (옮기기 `DEEP_LINK` url, 아래)    |
| `WEATHER_EVENING`          | 내일 날씨 또는 위치 설정 안내                                                            | 서비스       | 날씨                                   |
| `PREMIUM_GRANT_ENDING`     | 보상 기간 종료 24시간 전 (1.13.0+). 거래 알림(광고성 동의 불필요)                        | 거래         | 구독 화면                              |
| `PREMIUM_TRIAL_ENDING`     | 무료 체험 종료 3일 전. 서버 전용 타입이라 앱에는 `SYSTEM_NOTICE`로 보낸다(아래)          | 거래         | 구독 화면(`/settings/subscription`)    |
| `PREMIUM_RENEWAL_UPCOMING` | 연간 구독 자동 갱신 7일 전. 서버 전용 타입이라 앱에는 `SYSTEM_NOTICE`로 보낸다(아래)     | 거래         | 구독 화면(`/settings/subscription`)    |
| `INVITE_JOINED`            | 초대받은 사람이 수락해 친구가 됨 (1.13.0+)                                               | 거래         | 내 초대 화면 (`metadata.redemptionId`) |
| `INVITE_REWARDED`          | 초대한 사람의 발자국 보상 적용 (수락 1건에 1회, 프리미엄·친구 한도를 함께 적음, 1.13.0+) | 거래         | 내 초대 화면 (`metadata.redemptionId`) |
| `INVITE_PROGRESS`          | 초대받은 사람이 처음으로 할 일을 끝낸 날 초대한 사람에게 (수락 1건에 1회, 1.13.0+)       | 거래         | 내 초대 화면 (`metadata.redemptionId`) |
| `INVITE_QUALIFY_REMINDER`  | 하루만 더 하면 사용 시작인 초대받은 사람에게 마감 전 (수락 1건에 최대 1회, 1.13.0+)      | 참여         | 오늘 피드 (`metadata.redemptionId`)    |
| `VOICE_NOTE_DIGEST_READY`  | `notifyWhenDone`으로 맡긴 녹음 정리의 첫 확정 (2.0.0+). 할 일을 찾았는지로 본문이 다르다 | 거래         | 그 녹음 (`metadata.noteId`)            |

`BROWSER`, `WEBVIEW`, `NONE` action은 표의 기본 이동보다 우선한다. `DEEP_LINK`에 URL이 있으면 해당 내부 경로를 우선한다.

할 일이 대상인 알림(`todoId`가 있는 댓글·답글·좋아요 `TODO_SHARED`, `TODO_REMINDER`, 할 일 콕 `NUDGE_RECEIVED`)은 `PublishNotificationUseCase`가 발행할 때 그 할 일의 주인과 시작일을 `metadata.todoOwnerId`·`metadata.todoDate`(YYYY-MM-DD)로 더한다. 알림함은 metadata로, push는 payload `routing`으로 같은 값을 받는다(`notificationRoutingSchema`, 1.13.0+). 앱은 펼친 화면에서 목록 pane을 그 사람(친구면 친구 피드)의 그 날짜로 열고 상세 pane에 할 일을 고른다. 할 일이 이미 지워졌으면 더하지 않는다. 이 값이 없는 알림과 이 값을 모르는 앱은 표의 기본 이동을 따른다. `context`는 배포된 DTO 모양이라 늘리지 않는다.

공지(`SYSTEM_NOTICE`·`ADMIN_BROADCAST`·`ADMIN_TARGETED`)는 종류만으로 갈 곳을 정할 수 없어 `DEEP_LINK` url에 앱 경로를 싣는다. 경로는 `@aido/api/vocabulary`의 `NOTICE_DEEP_LINK_PATH`(`/feed`, `/achievements`, `/weather`, `/friends`, `/friends/invite`, `/settings/subscription`, `/settings/notifications`) 중에서만 고른다. 1.13.0 앱은 이 경로만 열고 모르는 경로·쿼리·상세 id 경로는 이동하지 않는다. 1.13.0 미만 앱의 동작과 버전 나눠 보내기는 [관리자 공지 링크와 앱 버전](notifications.md#관리자-공지-링크와-앱-버전)이다. url은 optional 추가 필드다.

### 푸시 navigation

push data의 `navigation`은 알림을 눌렀을 때 열 화면을 `kind`로 판별하는 유니온이다(`@aido/api`의 `notificationNavigationSchema`, kind 값은 `@aido/api/vocabulary`의 `NOTIFICATION_NAVIGATION_KIND`). 서버는 `toNotificationNavigation`(`push-dispatches/infrastructure/adapters/notification-navigation.mapper.ts`, 판정은 `shared/domain/notification-navigation.domain-service.ts`) 하나에서 kind별로 만들고, 앱은 `match(navigation).exhaustive()`로 목적지를 고른다.

| kind                 | 싣는 값                                                                                                                        | 알림                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TODO_COMMENT`       | `todoId`, `commentId`, `threadCommentId`(대화 머리 댓글 = `routing.threadRootId`), `activityKind`, `todoOwnerId?`, `todoDate?` | 댓글·답글·좋아요(`TODO_SHARED`)                                                                                                                                       |
| `TODO`               | `todoId`, `todoOwnerId?`, `todoDate?`                                                                                          | 댓글 재료가 없는 `TODO_SHARED`, `TODO_REMINDER`, 할 일 콕                                                                                                             |
| `NUDGE`              | `nudgeId`                                                                                                                      | 할 일 콕, `NUDGE_REPLIED`·`NUDGE_THANKED`                                                                                                                             |
| `CHEER`              | `cheerId`, `friendId`                                                                                                          | `CHEER_RECEIVED`                                                                                                                                                      |
| `FRIEND_FEED`        | `friendId`                                                                                                                     | `FOLLOW_ACCEPTED`, `FRIEND_COMPLETED`, `NUDGE_SUGGEST`, 할 일 없는 콕                                                                                                 |
| `WEATHER_RESCHEDULE` | `todoIds`, `reason`                                                                                                            | 옮기기 링크가 있는 `WEATHER_MORNING`                                                                                                                                  |
| `EXTERNAL_URL`       | `url`(http(s)), `presentation`(`BROWSER`·`WEBVIEW`)                                                                            | `BROWSER`·`WEBVIEW` 액션                                                                                                                                              |
| 화면만               | —                                                                                                                              | `FEED`, `FRIENDS`, `FRIEND_REQUESTS`, `WEATHER`, `ACHIEVEMENTS`, `REPORTS`, `SUGGESTIONS`, `INVITE`, `SUBSCRIPTION`, `NOTIFICATIONS`, `NOTIFICATION_SETTINGS`, `NONE` |

목적지는 `navigation`을 모르는 구 앱이 `type`·`action`·`context`·`routing`으로 고르는 곳과 같다. 그래서 `type`(`TODO_SHARED` 등 기존 값 포함)·`action`·`context`·`routing`은 구 앱 호환용으로 함께 싣는다. 계약을 통과하지 못하는 값이면 `navigation`을 싣지 않고, 앱 schema도 모양이 틀린 `navigation`만 버려 기존 필드로 이동한다. 알림함 REST 응답(`NotificationListResponseDto`)은 배포 앱 fingerprint에 고정돼 있어 `navigation`을 더하지 않는다.

| 공지         | url                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------- |
| Retention V2 | 단계 정책이 고른 `/feed` 또는 `/achievements`                                                 |
| 결제 문제    | `/settings/subscription`                                                                      |
| 온보딩 D0·D1 | `/feed`                                                                                       |
| 온보딩 D2    | `/friends`                                                                                    |
| 온보딩 D3    | `/settings/notifications` (시간을 고르는 리마인더 화면은 프리미엄 전용이라 알림 설정 첫 화면) |
| 온보딩 D5·D7 | 완료 0개면 `/feed`, 1개 이상이면 `/achievements`                                              |

초대 알림의 중복 방지는 저장 원장이 소유한다.

- `INVITE_JOINED`: `InviteRedemption.inviteeId` UNIQUE로 수락 1건에 한 번.
- `INVITE_REWARDED`: 수락을 REWARDED로 바꾼 실행만 그 수락의 APPLIED 지급 합계로 보낸다. 지급이 나뉘어도 수락마다 한 번이다. 초대받은 사람은 수락 응답에서 보상을 보므로 보내지 않는다.
- `PREMIUM_GRANT_ENDING`: `NotifyEndingPremiumGrants`가 체험 안내와 같은 `SweepBillingNoticesUseCase`로 돈다. 뒤에 다른 보상 기간이나 스토어 구독이 이어지는 기간은 후보에서 뺀다. 100건씩 `UPDATE … SET endingNotifiedAt WHERE endingNotifiedAt IS NULL RETURNING`으로 표시를 얻은 기간만 같은 트랜잭션에 알림을 기록해 기간마다 한 번이다.
- `PREMIUM_TRIAL_ENDING`: `premium-grant-sweep` 잡(같은 큐·잡 이름)이 보상 안내 뒤에 `NotifyEndingTrialsUseCase`를 돈다. 며칠 전 결제·보상 안내는 `SweepBillingNoticesUseCase` 하나가 묶음 읽기·야간 미루기·표시와 기록을 맡고, use case는 대상(source)·문구(notifier)·며칠 전·거르기 규칙만 넘긴다. 후보는 `periodType=TRIAL`·`trialEndingNotifiedAt IS NULL`·지금~3일 안에 끝나는 ACTIVE/CANCELLED 행을 `(expiresAt, id)` keyset으로 500건씩 최대 20묶음 읽는다. 시작할 때 이미 3일 이하로 남았거나 현지 야간인 사용자는 표시하지 않는다. 100건씩 `UPDATE … SET trialEndingNotifiedAt WHERE trialEndingNotifiedAt IS NULL RETURNING`으로 표시를 얻은 행만 같은 트랜잭션에 알림을 기록하므로 두 실행이 겹쳐도 한 번만 보낸다. 문구는 자동 갱신이면 "N일 뒤 {요금제}이 시작돼요 / 12월 9일 결제 예정 · 해지는 스토어에서"이고 요금제는 상품 ID로 정한 연간 구독·월간 구독, 모르는 상품이면 "구독"이다(billing `planTypeOfProduct`, Play의 `상품:기본요금제`는 `:` 앞만 본다). 해지했으면 "무료 체험이 N일 뒤 끝나요 / 12월 9일까지 이용 · 결제는 없어요"다. N과 날짜는 받는 사람 시간대 달력으로 센다(`system-notification.messages.ts`, Temporal 날짜 차이). 체험 끝은 스토어 `expiration_at_ms` 그대로이고 서버가 체험 길이를 계산하지 않는다. 금액은 체험 구매 웹훅에 없어 싣지 않는다.
- `PREMIUM_RENEWAL_UPCOMING`: 같은 잡이 체험 안내 뒤에 `NotifyUpcomingRenewals`를 돈다. 후보는 ACTIVE·`periodType` NORMAL(또는 null)·지금~7일 안에 끝나고, 다음 결제 상품(`nextProductId ?? productId`의 `:` 앞)이 연간이며, 그 사용자의 현재 체인(`currentStoreChainOf`: 유효한 체인 중 가장 늦게 시작한 체인, `/me`와 같은 규칙)인 행이다. Play는 요금제를 바꾸면 새 체인이 생기고 옛 체인이 원래 만료까지 ACTIVE로 남아, 옛 체인은 건너뜀(`skippedCount`)으로 센다. `Subscription.renewalNoticeExpiresAt`에 알린 기간의 `expiresAt`을 남겨 `renewalNoticeExpiresAt IS DISTINCT FROM expiresAt`인 행만 표시하므로 기간마다 한 번이고, 갱신으로 `expiresAt`이 바뀌면 다음 기간에 다시 보낸다. 표시는 읽은 만료 시각과 같을 때만 해 읽은 뒤 갱신된 행의 다음 기간을 미리 표시하지 않는다. 문구는 "N일 뒤 연간 구독이 갱신돼요 / 11월 9일 결제 예정 · 해지는 스토어에서"(en "Your annual plan renews in N days / Billing on Nov 9 · Cancel in your store")이고 금액은 국가별 스토어 가격이라 싣지 않는다. 캠페인 키 `premium_renewal_upcoming_v1`, metadata `{ subscriptionId }`.
- 세 안내 단계(보상 종료·체험 종료·연간 갱신)는 보상 정리 뒤 순서대로 각각 돌고, 한 단계가 실패해도 나머지를 보낸 뒤 잡을 실패로 끝내 pg-boss 재시도에 맡긴다(`billing.premium-grant.sweep.step.failed`의 `step`). 각 단계는 조건부 표시라 재실행에 멱등이다.
- `INVITE_PROGRESS`: 활동일 기록이 수락 행 잠금(`FOR UPDATE`)으로 직렬화되어 활동일이 0→1일로 바뀐 실행만 커밋 뒤 보낸다. 백필하지 않아 지난 소식을 보내지 않는다.
- `INVITE_QUALIFY_REMINDER`: 정비 작업이 후보(JOINED·미발송·초대한 사람 있음·보상 자격 있음·마감이 지금~3일 안)를 `(expiresAt, id)` keyset으로 500건씩 최대 20묶음 읽고, 할 일을 끝낸 날이 1일인 수락만 초대받은 사람 시간대(미상·UTC는 KST)의 다음 18:00에 `startAfter`로 넣는다(키 `invite-qualify-reminder:<수락>:<발송 시각>`).
  - 보낼 때 수락 행을 잠그고 자격·야간 여부·두 사람이 아직 친구이고 차단이 없는지·초대한 사람이 탈퇴하지 않았는지를 다시 본다. `InviteRedemption.qualifyReminderSentAt`과 알림 기록을 같은 트랜잭션에 남기고 푸시는 커밋 뒤 나간다.
  - 건너뛴 수락은 표시하지 않아 마감 전 다음 정비 실행이 다시 고른다. 참여 목적이라 동의·야간·하루 한도에 걸리면 알림함에만 남는다.
- 광고성 동의 재확인: 정보통신망법 시행령 제62조의 2년 고지다. `UserConsent`에서 동의(또는 마지막 재확인)가 24개월 전(`marketingReconfirmCutoff`) 이전인 활성 사용자를 userId keyset으로 500명씩 읽고, 100명씩 `UPDATE … SET marketingReconfirmedAt WHERE … 아직 대상 RETURNING`으로 표시를 얻은 사용자만 같은 트랜잭션에 알림을 남긴다. 문구는 "광고성 알림 수신에 동의 중이에요 / 2024.11.09 동의 · 설정에서 바꿀 수 있어요"이고 이동은 `/settings/notifications`다. 이메일로는 고지하지 않는다.
- `INVITE_ENABLED=false`면 두 알림을 보내지 않는다. 활동일·사용 시작과 지급 원장(PENDING)만 기록하고 지급 작업을 멈춘다. 다시 켜면 다음 정비 작업(매일 03:30 KST)이 남은 PENDING·FAILED 지급을 적용하므로 보상은 잃지 않는다.

## 날씨 알림

`SendWeatherMorningUseCase`·`SendWeatherEveningUseCase`는 앱 날씨 화면과 같은 v2(WeatherKit) 리포트를 weather의 공개 `WeatherReportReaderPort`(notification 쪽 `ReminderWeatherReportReaderPort`)로 읽는다. 그래서 KMA 격자가 없는 해외 위치(1.14.0+)도 날씨 알림을 받는다.

1. 대상: 설정 시각이 맞고 날씨 알림을 켠 활성 사용자 중 마지막 활동이 30일 안이고, 위치가 있고, 오늘 같은 알림을 받지 않은 사용자만. 이 단계 뒤에만 리포트·할 일을 조회하므로 대상이 아닌 사용자로 WeatherKit을 부르지 않는다. 날씨 알림은 야간 예외 타입이다.
2. 리포트: `GetWeatherReport`와 같은 `ReadWeatherReport`를 칸마다 부르는 `WeatherReportReaderPort.readReports`(geohash5 칸 캐시 `weather:v2:report:<칸>:<scope>`, `CacheStorePort.wrap` single-flight, 공급자 예보 만료까지 10~30분, 분 단위 예보가 있는 칸의 곧 강수 10분, 월 예산 절약 중 2시간 TTL → 실패 시 6시간 latest 스냅샷 → 칸별 1분 공급자 실패 캐시)를 쓴다. 같은 칸·언어 요청은 한 번만 읽고 칸은 4개씩 동시에 읽는다. 화면과 캐시를 공유하므로 **리포트용 WeatherKit `weather` 호출은 칸·scope(특보가 있는 칸만 언어별, 나머지는 공유)마다 리포트 TTL당 최대 1회(프로세스별 single-flight)**이며 알림 사용자 수에 비례하지 않는다. 이와 별도로 가용성 조회는 칸마다 7일, 출처 표기(attribution)는 언어마다 7일 캐시하고, 둘 다 실패하면 1분 동안 다시 부르지 않는다(가용성은 기본 dataset, 표기는 로고 없이 진행).
3. 할 일(아침만): planning 조회 포트(`TodoScheduleReaderPort`)로 오늘(알림 시간대) 남은 시각 지정·미완료·종일 아님 할 일을 읽는다(`scheduledTime ∈ [지금, 오늘 자정)`, 어제 이전에 시작해 오늘까지 이어지는 여러 날 할 일은 오늘의 같은 벽시계 시각). 날씨 화면 브리핑과 같은 조회다.
4. 판단(weather Context의 `weather-notification-briefing.domain-service.ts`. 할 일과 겹친 날씨는 날씨 화면 브리핑과 같은 `planWeatherBriefing`이 정하고, 기준값은 `@aido/api/vocabulary`의 `WEATHER_BRIEFING_RULES`): 시간별 강수 확률 50% 이상 = 비, 낮 체감 33°C 이상 = 더위, `THUNDERSTORMS` = 뇌우, 눈·진눈깨비·우박 = 눈, 최저 10°C 이하 = 쌀쌀. 아침은 할 일과 겹친 비·뇌우·눈 → 할 일과 겹친 더위 → 오늘 늦게 오는 비·눈 → 오늘 요약(상태·최고/최저·강수 확률) 순, 저녁은 내일 비·눈이 시작하는 때(새벽·오전·오후·저녁) 또는 내일 요약에 쌀쌀함을 더한다. "우산은 두고 나가도 돼요"는 내일 강수가 없고 확률이 20% 이하일 때만 쓴다(`isDry`). 시각과 오늘·내일은 알림 시간대(기기), 일별 예보는 위치 시간대 날짜로 찾는다.
5. 예보 없음: 캐시·latest 스냅샷까지 없으면 그날은 보내지 않고 발송 로그 `unavailableCount`에 센다. KMA로 다시 읽지 않는다.

비·뇌우·더위와 겹친 할 일 알림은 `action: { type: "DEEP_LINK", url: "/weather/reschedule?todoIds=12,15&reason=rain|heat" }`를 싣는다. url은 `@aido/api/vocabulary`의 `buildWeatherRescheduleDeepLink`(경로 `WEATHER_RESCHEDULE_DEEP_LINK`, 이유 `WEATHER_RESCHEDULE_REASONS`)로 만든다. 1.13.x 이하 앱은 날씨 알림을 종류로만 이동하므로 url을 무시하고 `/weather`를 연다. 1.14.0 앱은 이 url을 읽어 옮기기 화면을 바로 열고, 1.15.2 앱은 같은 대상을 `navigation`(`WEATHER_RESCHEDULE`)으로 읽는다.

## 문구와 변형 선택

- 한국어와 영어 카탈로그는 키, variant 수, 플레이스홀더가 항상 같아야 한다.
- 한국어 푸시는 모든 카탈로그가 앱 화면과 같은 해요체를 쓴다. 보조 용언은 붙여 쓰고(`해볼까요`, `적어봐요`), 합니다체와 섞지 않는다. 사람 이름에는 `님`을 붙이고 이름을 모르면 `친구`를 쓴다. 친구 요청·수락은 "친구가 친구 요청을…"처럼 겹치므로 보낸 사람 이름이 비었거나(공백뿐 포함) 그 언어의 대체 이름(`친구`·`A friend`)과 같을 때만 이름 없는 문구(`FOLLOW_NEW_UNNAMED`·`FOLLOW_ACCEPTED_UNNAMED`, variant `default`)를 쓴다. 프로필 이름이 없는 사용자는 Aido ID(userTag)로 부르므로 이름 있는 문구다. 이름 없는 문구는 templateKey `follow.request.unnamed`·`follow.accepted.unnamed`로 따로 집계한다. 죄책감·조롱·가짜 긴급함·과한 유행어는 쓰지 않는다.
- 친구가 앱에서 고른 콕 답장(`replyKind`, 카탈로그 `nudgeReply`)처럼 사용자가 보낸 말은 앱 버튼 문구 그대로 인용한다.
- 영어는 sentence case와 축약형을 쓰는 자연스러운 표현으로 쓰고 한국어를 직역하지 않는다. 문장 중간에서 이름을 모르는 친구는 `your friend`로 부른다.
- 결제·계정·보안 알림은 농담 없이 명확하게 쓴다.
- 카피를 바꾸면 `NOTIFICATION_COPY_REVISION`을 바꾼 날짜(`YYYY-MM-DD`)로 올려 `metadata.copyRevision`으로 이전 문구와 성과를 나눈다. 서버는 버전 번호 없이 배포마다 나가므로([버전](../../../docs/conventions/git.md#버전)) 앱 릴리스 버전을 쓰지 않는다.
- 제목은 사실(누가·무엇을·몇 개), 본문은 도움이 되는 한 가지다. 재료(할 일 이름·시각·개수)가 날마다 달라지는 알림은 문구를 하나(`default`)만 두고, 내용이 늘 같은 알림만 `v1`·`v2`로 돌린다. 길이는 ko 제목 25자·본문 40자, en 제목 45자·본문 80자 안팎이다. 할 일 이름이 길면 이름만 줄이고, 이름이 공백뿐이면 이름 없는 문구를 쓴다. 이모지는 쓰지 않는다. 사용자가 적은 이름·할 일·메시지의 이모지는 그대로 둔다.
- 반복 캠페인은 `campaignKey + templateKey + recipientId + occurrenceKey`로 variant를 결정한다. 같은 사용자·같은 발생 건은 재시도나 서버 재시작 뒤에도 문구가 바뀌지 않는다.
- `templateKey`는 아침·저녁 갈래, 날씨 조건처럼 한 캠페인 안의 의미상 다른 카피 풀을 구분한다. `variantId`에도 포함되므로 서로 다른 문구가 같은 ID로 집계되지 않는다. `campaignKey`는 카피나 대상 정책이 바뀔 때만 버전을 올린다. `variantId`는 실제 선택된 문구를 함께 기록한다.
- 템플릿을 없애거나 재료를 늘리면 알림함에 남은 옛 `copyKey`·`copyFacts`는 저장한 문구로 보인다(`renderNotificationCopy`가 null). 이름이 같은 템플릿의 뜻을 바꾸지 않는다. 사용자 작성 메시지와 결제·운영 공지는 내용을 임의로 변형하지 않는다.

## 타임존 처리

발송 시각 판단(배송·야간 자격·리마인더 sweep의 현지 시각·리마인더 날짜 세기·날씨 알림의 오늘·내일·AI 제안과 리포트의 발송 창)은 미상/무효 및 UTC와 같은 시간대(`UTC`·`Etc/UTC`·`GMT`)를 KST로 해석하는 `resolveDeliveryTimezone`을 쓴다. 한 사용자의 리마인더 시각과 야간 판정이 같은 시계를 보게 하려는 것이고, 일반 날짜 계산의 UTC fallback(`resolveDateBoundaryTimezone`)과 별도 정책이다. retention 단계 SQL의 예외는 [날짜](../../../docs/conventions/dates.md#2-오늘과-시간대의-출처)에 있다.

- 푸시 기기 보고의 시간대 처리는 [푸시 발송](push-delivery.md#기기와-토큰)에 있다.
- 시간대 문자열 해석은 `parseTimezoneName`(Temporal) 하나다. 런타임이 아는 IANA 이름은 대소문자만 맞춰 그대로 저장하고(`Asia/Calcutta`·`US/Pacific` 같은 옛 이름도 다른 이름으로 바꾸지 않는다), 고정 오프셋(`+09:00`)·빈 값·모르는 이름은 유효하지 않다.
- 설정 API의 모르는 IANA 타임존은 `400 SYS_0002`로 거부한다. 고정 오프셋과 UTC와 같은 이름(기기 보고 규칙)은 오류 없이 시간대만 반영하지 않는다.
- 활성 스케줄 타임존 목록은 저장값을 그대로 모두 주고 sweep이 발송 시간대 규칙으로 현지 시각을 정한다. 저장된 UTC·잘못된 값의 사용자는 서울 묶음에서 저장값 그대로 조회된다. 일반 API의 누락·오류 값과 날짜 계산이 필요한 방어 경로는 `UTC`로 폴백한다.
- 서버 푸시 문구의 시각(아침·저녁 첫 일정, 날씨 브리핑의 할 일·비 시작 시각)은 사용자의 `timeFormat`(12·24시간)을 따른다(ko "오후 3시"·"15시", en "3 PM"·"15:00"). 알림함 다시 렌더링을 위해 `copyFacts.timeFormat`에 남기고 이 값이 없는 옛 사실은 12시간이다.
- 모든 고정 시각, 로컬 날짜 중복 키, 참여 유도 일일 한도는 IANA 타임존과 DST를 반영한다.
- 사용자가 고른 아침·저녁 리마인더와 아침·저녁 날씨 알림 시각은 그 분에만 울린다(멈춘 사이 놓친 분은 sweep의 15분 따라잡기가 보낸다). 같은 현지 날짜에는 한 번이다. 봄 DST로 없는 시각(뉴욕 3월 02:30)은 틈 바로 뒤 첫 분(03:00)에, 가을에 두 번 오는 시각(뉴욕 11월 01:30)은 앞의 것에만 보낸다(`reminderTimesDueAt`).
- 온보딩 Day·유저 상태의 날수·찔러보기 친구 쉰 날은 시간대 묶음의 현지 달력 날짜로 센다(`localDaysSince`). UTC 자정 기준 24시간 단위로 세지 않는다(가입 시각에 따라 안내가 하루씩 밀린다).

## 구버전 클라이언트 호환성

모든 출시 앱이 요구하는 푸시 data 필드 `notificationId`, `type`, `action`, `context`의 이름과 의미는 바꾸지 않는다. 그 뒤에 더한 `dispatchId`, `campaignKey`, `variantId`, `purpose`, `marketingOptOutToken`, `navigation`은 모두 optional이고, 새 필드도 optional로만 더한다. 구 앱 Zod object는 알 수 없는 optional 필드를 제거하므로 그대로 파싱된다.

호환성 테스트는 Git 릴리스 이력의 실제 알림 타입 enum을 반영한 v1.0–v1.1, v1.2–v1.4 스키마와 현재 `pushNotificationDataSchema`로 같은 서버 payload를 각각 파싱한다. OpenAPI paths/components 스냅샷도 별도로 고정한다.

앱 계약 enum(`@aido/api` `NOTIFICATION_TYPE`)에 없는 서버 전용 타입(`PREMIUM_TRIAL_ENDING`·`PREMIUM_RENEWAL_UPCOMING`)은 `shared/domain/notification-client-capability.domain-service.ts`의 `toWireNotificationType` 한 곳에서 푸시 `type`과 알림함 `type`을 `SYSTEM_NOTICE`로 바꿔 보낸다. 저장·중복 방지·카테고리(`NOTICE`)·`navigation`(`SUBSCRIPTION`)은 서버 타입으로 정하고, `DEEP_LINK` url `/settings/subscription`을 함께 실어 1.13.0+ 앱도 구독 화면을 연다. 그래서 최소 앱 버전이 없고 모든 앱이 받는다.

새 알림 타입의 최소 앱 버전은 `shared/domain/notification-client-capability.domain-service.ts`의 `NOTIFICATION_MIN_APP_VERSION` 한 곳에서 정한다(`NUDGE_REPLIED`·`NUDGE_THANKED` 1.11.0, `INVITE_JOINED`·`INVITE_REWARDED`·`INVITE_PROGRESS`·`INVITE_QUALIFY_REMINDER`·`PREMIUM_GRANT_ENDING` 1.13.0, `VOICE_NOTE_DIGEST_READY` 2.0.0). 알림함 조회·미읽음 수·전체 읽음과 푸시 토큰 필터가 같은 함수를 쓰므로 그보다 낮은 `X-App-Version`(또는 헤더 없음)에는 해당 알림이 보이지 않고 그 버전 미만 기기로 푸시하지 않는다. 미읽음 수 캐시는 지원 단계(`legacy`·`since-1.11.0`·`all`·`since-2.0.0`)마다 나눈다. `all`은 1.13.0 단계의 이름이고 새 단계를 더해도 옮기지 않는다([호환](../../../docs/conventions/compatibility.md)).

정기 발송은 수신자 묶음마다 저녁 리마인더와 90분 뒤의 소셜 다이제스트 작업을 같은 트랜잭션에 저장한다. 예약에 실패하면 해당 묶음만 되돌리고 재시도 때 이미 알림을 받은 사람은 건너뛴다. 작업 키는 알림의 현지 날짜, 시간대, 정렬한 수신자 CUID 목록으로 정한다. 작업에는 시간대와 수신자 CUID 목록만 담는다. 목록이 없으면 시간대 전체로 넓혀 보내지 않는다(`SendSocialDigestUseCase`).
