# 모델

모델은 앱의 업무 규칙이고, mapper는 바깥 값을 모델로 바꾸는 유일한 곳이다. 업무 규칙이 바뀌면 모델만, 서버 필드가 바뀌면 mapper만 고친다. 기준 파일은 `features/planning/category/domains/todo-category.model.ts`와 `apis/todo-category.mapper.ts`다. 폴더 골격은 [structure](./structure.md), Api·쿼리는 [data](./data.md), 폼은 [forms](./forms.md)에 있다.

## 모델과 Policy

`domains/{entity}.model.ts` 하나에 한 엔티티의 모양과 업무 규칙을 모은다.

- **모양.** Zod 클라이언트 모델 `xSchema`와 `type X = z.infer<typeof xSchema>`다. 서버 응답 모양이 아니라 앱이 쓰는 모양이다. 목록 인터페이스의 타입(`FilterX = (x: X) => boolean`, `OrderByX`)도 여기에 둔다.
- **원시 인자 순수 함수.** 모델이 아닌 값(날짜 key, 수, 문자열)만 받는 규칙은 모듈 `function`으로 export하고 따로 테스트한다. 인자 이름이 단위를 말한다(`calculateRangeEndDate(startDate, days)`). 규칙 이름은 `can`·`should`·`is`·`has`(긍정형), `get`, `calculate`, `find`(없으면 `null`), `with`(불변 갱신), `filterBy`·`orderBy`로 시작하고 새 값을 만드는 것은 `create*`다. 정렬은 es-toolkit `orderBy`·`take`로 한다(원본을 바꾸지 않고, Hermes에 `toSorted`가 없다).
- **Policy는 메서드 객체다.** `export const XPolicy = { method(x: X, …) { … } }`. 메서드는 순수 함수를 조합하고 다른 메서드는 `this.other(x)`로 부른다. 다른 메서드를 부르는 메서드는 반환 타입을 적는다(서로 부르면 추론이 순환한다). 화살표 속성, 별칭, 펼침, class를 쓰지 않는다(`aido/policy-facade`).
- **메서드는 호출로만 쓴다.** 값으로 넘기면 `this`가 끊긴다. 콜백은 화살표로 감싼다(`notifications.filter((notification) => NotificationPolicy.isUnread(notification))`, `aido/no-unbound-policy-method`).
- **Policy 메서드의 첫 인자는 모델 전체다.** 값 하나만 필요해도 `notification: Notification`으로 받고 `Pick`·`Partial`·객체 리터럴로 좁히지 않는다. 목록 규칙은 `readonly X[]`를 받는다. 모델 일부(폼 값, 검색어, route id, `select` 결과)만 가진 곳의 규칙은 원시 인자 순수 함수다. 다른 파일의 모델을 받는 규칙은 그 모델의 Policy에 둔다(`aido/policy-model-parameter`).
- **모델을 받는 규칙의 입구는 Policy 하나다.** 모델을 첫 인자로 받는 함수를 낱개로 export하지 않는다. Policy 밖 export는 스키마, 타입, `create*`, 원시 인자 순수 함수뿐이다(`aido/model-exports`, `aido/model-function-exports`).
  - 예외는 목록에 넘기는 거르기·정렬 키다. 모델 하나를 받는 `filterBy{X}(model, 값)`·`orderBy{X}(model)`은 낱개 함수로 export해 `filters`·`orderBy`와 es-toolkit `orderBy`·`sortBy`에 값으로 넘긴다(`orderBy={orderByAnnualRate}`). Policy 메서드는 `this` 때문에 값으로 넘기지 못한다. 목록을 받거나 판정·계산인 규칙은 이 이름으로 빼지 않는다.
- **한 파일, 한 엔티티, 한 Policy.** 두 엔티티가 섞이면 파일을 나눈다(`push-notification.model.ts`, `push-notification-response.model.ts`). `create*`는 Policy에 넣지 않는다. 하루 판정은 `DailyCompletionPolicy`, 기간 안의 날짜 교체와 삭제는 `DailyCompletionsPolicy`가 맡는다. 규칙 없는 모델에는 빈 Policy를 만들지 않는다.
- **업무 규칙 표**는 모델 파일 안 비공개 상수이고 `satisfies Record<Union, …>`를 건다. 서버가 종류를 더하면 빌드가 깨진다.
- **인자는 도메인 단위 이름이다.** `monthlyAmount`·`dueDateKey`처럼 무엇의 어떤 단위인지 이름에 넣는다. 모델 파일 이름에 상태 접두사(`pending-`·`current-`)를 붙이지 않는다(엔티티 이름이다). 파일·타입·Policy는 같은 엔티티 이름이다(`todo-import-collection.model.ts` → `TodoImportCollection`·`TodoImportCollectionPolicy`).
- **시각은 인자다.** 지금·오늘·시간대를 받고 `Date.now()`·`new Date()`·기기 시간대를 읽지 않는다(`aido/no-clock-read`, `domain-model-clock`). 기간 규칙은 사실로 이름 짓고(`isPromptSnoozed`, `isInActivationWindow`) 상수 이름에 단위를 넣는다(`PUSH_PROMPT_SNOOZE_DAYS`).
- **여러 모델이 함께 쓰는 원시 규칙**(임시 id 판정, 순서 바꾸기 최소 개수, 글자 단위 자르기)은 `shared/domains`의 모델 파일에 둔다. 모델은 `shared/utils`를 import하지 않는다.
- **import는 zod, `@aido/api/vocabulary`·`common`·`errors`, 순수 `shared/date`, `shared/constants/time-units`, 다른 모델뿐이다.** 계약(`@aido/api` 루트·`contracts/*`), `core/ports`, `schemas/`, `constants/`, i18n, `shared/ui`, `react-native`, React, TanStack을 import하지 않는다(`domain-model-contract`, `domain-model-presentation`, `domain-model-constants`).
- **Zod는 최신 문법만 쓴다.** `z.int()`, `z.iso.*`, `z.email()`·`z.url()`, `z.enum(튜플)`, `z.discriminatedUnion`, `z.codec`, `.brand<'X'>()`. `z.nativeEnum`, `z.string().email()`, `.passthrough()`는 쓰지 않는다.

### Policy에 두는 규칙

메서드마다 "화면이 없어도(서버·위젯·알림에서도) 뜻이 있는 규칙인가?"를 묻는다. 아니면 Policy가 아니다. Policy는 화면 판단에 필요한 업무 사실(`isChargedReview`, `hasNewPawPrints`)과 의미 값(등급, 단계, 종류, 한도 일수)만 돌려주고, 나머지는 아래 자리가 맡는다. 이름도 화면이 아니라 업무 값을 말한다(`getDisplayState`가 아니라 `getStatus`, `shouldShowX`가 아니라 그 근거인 `isDenied`). 화면 말은 `aido/model-no-presentation`이 막는다.

| 모델에 넣지 않는 것                            | 둘 곳                                                                                           |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 문구·i18n 키, 포맷, 색 토큰, 아이콘            | `utils/{name}.view-model.ts`(`get{X}LabelKey`·`format{X}`), 컴포넌트의 `satisfies Record<…>` 맵 |
| 좌표·도형                                      | `utils/{name}.geometry.ts`                                                                      |
| 접힘·펼침, 칸 번호·판 나누기, 강조할 글자 범위 | `utils/{name}.view-model.ts`(`getCollapsedHiddenReplyCount`·`getPawPrintBoardIndex`)            |
| 뒤로 가기, 시트 닫기·바깥 탭, 포커스·키보드    | 그 화면의 훅(제목 줄의 `useTodoCommentBack`·`useQuickVoiceSheet`)                               |
| 표시 방식(배너·조용히, 창 배치, 노출 시간)     | `utils/`의 UI 판단, 창 배치는 `shared/ui/adaptive-pane/window-layout.ts`                        |
| 폴링 간격·`staleTime`·재시도 지연              | `queries/{entity}.queries.ts`, 세션은 `services/{name}.session.ts`의 지역 표                    |
| 쿼리 데이터 거르기·묶기                        | `queries/`의 `select{X}`([data](./data.md#흐름-mapper--캐시--select--view-model))               |
| 폼 값·초안·저장 모양                           | `schemas/*-form`·`-draft`·`-storage.schema.ts`                                                  |
| 서버가 계산한 값의 재계산                      | 하지 않는다([서버·앱 책임](../../../../docs/conventions/ownership.md))                          |
| 다른 기능 Policy의 재수출·위임                 | 쓰는 곳이 그 Policy를 직접 부른다                                                               |

쿼리 데이터를 거르고 묶는 일은 `queries/`의 `select`가 한다. 묶는 기준이 업무 규칙이면(어느 카테고리를 어떤 순서로, 빈 묶음을 둘지) 그 규칙은 Policy에 두고 `select`가 부른다(`FriendTodoListPolicy.groupByCategory`).

view-model은 모델 → 라벨 키·포맷·색 토큰만 한다. 판정은 Policy, 파싱은 mapper, 쿼리 데이터 묶기는 `select`다. 내보내는 함수는 `get{X}`(표시 값·목적지)·`get{X}LabelKey`·`format{X}`(글자)이고 `to*`는 mapper의 동사라 쓰지 않는다. 할 일이 그것뿐이면 view-model 파일을 두지 않는다.

```ts
// 목표 모양: features/notification/domains/notification.model.ts
import { notificationTypeSchema } from '@aido/api/common';
import { dateKeySchema } from '@src/shared/date/date-key';
import { instantSchema } from '@src/shared/date/instant';
import { z } from 'zod';

export type NotificationType = z.infer<typeof notificationTypeSchema>;

// 알림을 누르면 열 곳. 서버 navigation 종류와 1:1이고 칸은 앱이 쓰는 것만 둔다
export const notificationTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('NOTIFICATIONS') }),
  z.object({ kind: z.literal('FRIEND_FEED'), friendId: z.string() }),
  z.object({
    kind: z.literal('TODO'),
    todoId: z.int().positive(),
    ownerId: z.string().nullable(),
    dateKey: dateKeySchema.nullable(),
  }),
  // … 종류마다 한 줄
]);
export type NotificationTarget = z.infer<typeof notificationTargetSchema>;

export const notificationSchema = z.object({
  id: z.int().positive(),
  type: notificationTypeSchema,
  isRead: z.boolean(),
  target: notificationTargetSchema,
  receivedCheer: z
    .object({
      cheerId: z.int().positive(),
      senderId: z.string(),
      senderName: z.string().nullable(),
    })
    .nullable(),
  createdAt: instantSchema,
});
export type Notification = z.infer<typeof notificationSchema>;

// 알림을 만든 프리미엄 AI 기능. 서버가 종류를 더하면 이 표가 빌드를 막는다
const AI_FEATURE_BY_TYPE = {
  // 종류마다 한 줄
} as const satisfies Record<NotificationType, 'AI_REPORT' | 'AI_SUGGESTION' | null>;

export const NotificationPolicy = {
  findAiFeature(notification: Notification) {
    return AI_FEATURE_BY_TYPE[notification.type];
  },

  isUnread(notification: Notification) {
    return !notification.isRead;
  },

  // 다른 메서드를 부르면 반환 타입을 적는다
  isUnreadAiFeature(notification: Notification): boolean {
    return this.isUnread(notification) && this.findAiFeature(notification) != null;
  },
};
```

## Mapper

- `apis/{entity}.mapper.ts`에만, 엔티티당 하나다. 서버 DTO든 OS·SDK 값이든 "바깥 값 ↔ 모델"은 이 파일에서 바꾼다.
- 순수 함수다. 포트·시계·로그를 쓰지 않고 DI에 넣지 않는다.
- 이름은 `to{Model}(dto)`, `to{X}Request(values)`, `to{X}FormValues(model)`, `parse{X}(unknown): X | null`이다. 같은 요청을 만드는 곳이 여럿이면 mapper 하나로 모은다.
- 버린 칸을 로그로 남겨야 하는 입력(푸시 data)은 `parse{X}`가 `{ x: X | null, droppedPaths }`를 돌려준다(`parsePushNotification`: 엄격 스키마가 실패하면 칸마다 `.catch`한 스키마로 다시 읽는다). 경로에는 값을 싣지 않고, 로그는 부르는 훅이 남긴다.
- 계약의 열거·유니온은 `satisfies Record<ContractEnum, …>`나 `match().exhaustive()`로 빠짐없이 바꾼다. brand·enum은 `schema.parse`로 붙이고 `as`로 단정하지 않는다.
- 결과는 plain 값이다. 날짜는 문자열 brand(`Instant`, `DateKey`, `TimeOfDay`)로 바꾸고 `Date`·class를 넣지 않는다. 그래야 Query의 structural sharing이 같은 값의 참조를 지킨다(`memo.mapper.test.ts`의 `toMemoPage` › `재조회의 구조 공유`, `bootstrap/providers/query-cache-structural-sharing.test.tsx`).

```ts
// apis/notification.mapper.ts: 서버 navigation이 바뀌면 여기만 고친다
export function toNotificationTarget(
  navigation: NotificationNavigationDto | undefined,
): NotificationTarget {
  if (navigation == null) {
    return { kind: 'NOTIFICATIONS' };
  }
  return match(navigation)
    .returnType<NotificationTarget>()
    .with({ kind: 'FRIEND_FEED' }, ({ friendId }) => ({ kind: 'FRIEND_FEED', friendId }))
    .with({ kind: 'TODO' }, ({ todoId, todoOwnerId, todoDate }) => ({
      kind: 'TODO',
      todoId,
      ownerId: todoOwnerId ?? null,
      dateKey: todoDate == null ? null : dateKeySchema.parse(todoDate),
    }))
    // … 종류마다 .with 한 줄
    .exhaustive();
}
```

## 스키마

`schemas/`에는 모델이 아닌 모양만 둔다. 파일은 `{name}-{접미사}.schema.ts`다(ls-lint).

| 접미사                 | 모양                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `-form`                | 폼 값. 계약의 요청 스키마에서 `pick`·`omit`·`extend`로 유도한다                             |
| `-params`              | route 값(`{name}ParamsSchema`, [state-and-routing](./state-and-routing.md))                 |
| `-request`·`-response` | 서버와 주고받는 모양. 계약에서 유도하고 모델이 아니다                                       |
| `-payload`             | 다른 프로세스와 주고받는 메시지(푸시 data, 위젯 timeline props)                             |
| `-storage`             | 기기 저장 모양과 저장 값 정의 `defineStoredValue`. 모델과 같으면 모델 스키마를 `extend`한다 |
| `-draft`               | 저장하는 작성 중 초안                                                                       |
| `-query-key`           | 쿼리 키에 들어가는 값                                                                       |
| `-entry`               | 앱에 묶은 정적 목록 한 줄(whats-new 릴리스)                                                 |

모델이 `schemas/`를 import하지 않는다. 방향은 `schemas/` → `domains/`다.

## 서버와 공유

계약은 `@aido/api`가, 앱 모델은 앱이 소유한다. 서버·앱 공유 값은 `@aido/api`에 추가만 한다.

| 진입점                         | 내용                                                                     | import할 수 있는 곳                                      |
| ------------------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------- |
| `@aido/api/vocabulary`         | 용어 튜플·상수·한도(`NOTIFICATION_CATEGORY`, `TODO_LIMITS`)              | 어디서나                                                 |
| `@aido/api/common`             | 응답 봉투, 날짜·시각 스키마, 공용 값 스키마(`entityIdSchema`, 알림 종류) | 어디서나. 모델도 쓴다                                    |
| `@aido/api/errors`             | `ErrorCode`·`Errors`, 코드별 `details` 스키마, `HttpStatus`              | 어디서나                                                 |
| `@aido/api/contracts/<x>/v<n>` | 요청·응답 스키마와 DTO 타입                                              | `apis/`, `schemas/`, `shared/infra/http`, 테스트 fixture |

- 한 모양은 한 번만 정의한다. 계약에서 `pick`·`omit`·`extend`로 유도하고 같은 필드를 다시 적지 않는다. 공백 정리는 `trimmed(contract.shape.title)` 하나로 한다.
- 앱 안에서 여러 기능이 쓰는 같은 모양은 `shared/domains/`에 하나다(`user-summary.model.ts`, `cursor-page.model.ts`).
- 값 목록은 vocabulary 튜플에서 유도한다(`z.enum(AI_REPORT_TYPES)`). 한도 숫자를 앱에서 다시 적지 않는다. 앱에만 있는 공유 값은 vocabulary나 common으로 올린다.
- DTO 타입 별칭은 `{X}Dto`로 통일한다(`import type { TodoCategory as TodoCategoryDto } from '@aido/api/contracts/todo-category/v1'`). 루트 `@aido/api`는 쓰지 않는다.
- 기능 오류는 `domains/{feature}.error.ts` 하나에 둔다: 코드 표, `isXxxError`, `ErrorCode` → 폼 칸 매핑. `details`는 공유 스키마로 읽고 mapper를 거꾸로 import하지 않는다. 분류·표시 규칙은 [error-handling](../error-handling.md)이 원본이다.
- mapper fixture는 계약 스키마로 검증해 만든다. 계약과 어긋난 fixture로 통과하는 테스트를 막는다([testing](../testing.md)).

## 파싱

바깥에서 오는 값은 경계 한 곳에서 한 방식으로 읽는다.

| 입력                                     | 방식                                                              | 실패할 때                        |
| ---------------------------------------- | ----------------------------------------------------------------- | -------------------------------- |
| 서버 응답                                | `parseApiResponse`(strict, `shared/errors/parse-api-response.ts`) | throw → 경계 + Sentry            |
| 앞으로 서버가 더할 열거                  | 계약 `.catch(UNKNOWN)` + 로그                                     | 그 칸만 대체                     |
| 푸시 data·딥링크·위젯 명령·설치 referrer | mapper `parse{X}(unknown): X \| null` 하나                        | `null` → 안전한 기본 이동 + 로그 |
| route params                             | route 파일 `useRouteParamsOrRedirect`, 안쪽은 같은 스키마의 튜플  | 화면 단위로 되돌림               |
| 기기 저장 값                             | `defineStoredValue`(`.catch`, `migrate`)                          | `fallback`                       |
| 폼                                       | `zodResolver` 하나                                                | 칸 오류                          |
| 빌드 설정                                | `parse`                                                           | 시작할 때 throw                  |

## null·undefined

곳마다 `null`·`undefined` 중 무엇을 쓰는지는 [nullish의 클라이언트 표](../../../../docs/conventions/nullish.md#6-클라이언트-모바일)가 원본이다. 모델에 해당하는 것은 둘이다.

- 모델·Policy·`find*`의 "없음"은 `null`이다. 모델 스키마에 `.optional()`을 쓰지 않고, 계약이 `.optional()`로 더한 응답 칸은 mapper가 `null`로 바꾼다.
- `?? undefined`로 `null`의 출처를 지우지 않는다. 결과가 세 갈래 이상이면 판별 유니온이다.

## 호환

앱은 이 버전의 코드와 지금 서버만 보고 옛 앱·옛 서버 응답을 위한 분기, 대체 경로, mapper 기본값을 두지 않는다. 남기는 셋(업그레이드한 기기의 저장 값, 이미 퍼진 링크, 앞으로 나올 서버 값)과 지울 시점은 [compatibility](../../../../docs/conventions/compatibility.md#2-외부-계약-바꾸지-않는다)가 원본이다.

## 서버·클라이언트 계산 경계

무엇을 서버가 계산하고 앱이 읽기만 하는지는 [서버·앱 책임](../../../../docs/conventions/ownership.md) 한 곳이다. 앱에서는 서버 값을 mapper가 모델로 바꾸고 Policy가 그대로 읽으며, 응답에 값이 없으면 앱에서 만들지 않고 서버 응답 필드를 요청한다.
