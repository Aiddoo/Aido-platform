# 이름 사전과 서버 코드 규칙

파일·클래스·메서드·상수 이름을 정하거나 값 목록을 선언할 때 읽는다. 서버·앱 공통 코드 규칙은 [루트 AGENTS](../../../../AGENTS.md#공통-코드-규칙), 주소·칸·UseCase·큐 이름은 [이름](../../../../docs/conventions/naming.md), 함수 모양은 [함수 형태](../../../../docs/conventions/functions.md)에 있고, 여기에는 서버에만 해당하는 사전과 근거를 둔다.

## 역할별 이름

| 역할            | 파일                                                                 | 클래스·심볼                                           | 메서드 규칙                                                                                                                                                                   |
| --------------- | -------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aggregate Root  | `memo.aggregate.ts`                                                  | `Memo`                                                | `static create`·`static reconstitute(primitives)`·`toPrimitives()`(타입 `MemoPrimitives`)                                                                                     |
| 하위 Entity     | `todo-item.entity.ts`                                                | `TodoItem`                                            | 같음                                                                                                                                                                          |
| 식별자 VO       | `memo-id.vo.ts`                                                      | `MemoId`                                              | `static generate()`(앱 생성) 또는 Repository `nextId()`(DB 시퀀스), `static reconstitute`                                                                                     |
| 값 VO           | `memo-content.vo.ts`                                                 | `MemoContent`                                         | `static create(raw)`(검증)·`static reconstitute(raw)`·`value`·`equals`                                                                                                        |
| 도메인 이벤트   | `todo-changed.event.ts`                                              | `TodoChangedEvent`                                    | 안 이벤트 `<aggregate>.<과거형>`, 내보내는 이벤트 `<context>.<aggregate>.<과거형>`                                                                                            |
| 도메인 서비스   | `premium-access.domain-service.ts`                                   | 순수 함수 `premiumGrantTermEndsAt()`                  | 입력은 이름 붙은 객체 하나, 반환은 값 또는 판별 유니온, `now`는 인자                                                                                                          |
| UseCase         | `create-memo.use-case.ts`                                            | `CreateMemoUseCase`                                   | 공개 메서드는 `execute(command)` 하나(`aido/use-case-single-execute`). 입력 `CreateMemoCommand`·`ListMemosQuery`                                                              |
| Port            | `memo.repository.port.ts`                                            | `abstract class MemoRepositoryPort`                   | 아래 Repository 규칙                                                                                                                                                          |
| Read Port       | `todo-comment.reader.port.ts`                                        | `TodoCommentReaderPort`                               | Aggregate가 아닌 projection만                                                                                                                                                 |
| Read Model      | `todo-comment.read-model.ts`                                         | `TodoCommentThreadReadModel`(type)                    | 불변 데이터                                                                                                                                                                   |
| Repository 구현 | `drizzle-memo.repository.ts`                                         | `DrizzleMemoRepository`                               |                                                                                                                                                                               |
| 행 매퍼         | `memo-row.mapper.ts`                                                 | `toMemo(row)`·`toMemoRow(memo)`                       |                                                                                                                                                                               |
| 조회 조각       | `user-blocks.query-fragment.ts`                                      | 순수 Drizzle 조건·서브쿼리 함수 `hasNoBlockWith()`    | 소유 Context가 public으로 연다. 다른 Context가 그 테이블을 직접 읽지 않고 SQL에 붙인다. slice 안 reader·저장소끼리 나눠 쓰는 조각도 같은 접미사를 쓰고 public으로 열지 않는다 |
| 외부 어댑터     | `expo-push-channel.adapter.ts`                                       | `ExpoPushChannelAdapter`                              | 공급자 이름은 이 파일·클래스·`*.wire.ts`에만                                                                                                                                  |
| 외부 wire       | `weatherkit.wire.ts`                                                 | `weatherKitWeatherSchema`                             | 응답은 모두 Zod `parse`                                                                                                                                                       |
| 큐 정의·소비    | `todo-reminder.queue.ts`·`todo-reminder-queue.processor.ts`          | `TODO_REMINDER_QUEUE`·`TodoReminderQueueProcessor`    | 이름·payload schema·재시도·DLQ는 `defineQueue` 한곳                                                                                                                           |
| 주기 작업       | `timezone-reminder-sweep.scheduler.ts`                               | `TimezoneReminderSweepScheduler`                      |                                                                                                                                                                               |
| 이벤트 구독     | `invitee-activity.event-handler.ts`                                  | `InviteeActivityEventHandler`                         |                                                                                                                                                                               |
| HTTP            | `http/v1/memo.controller.ts`·`memo.dto.ts`·`memo-response.mapper.ts` | `MemoController`·`CreateMemoDto`·`toMemoResponse()`   | DTO는 컨트롤러별 한 파일, 응답 문구는 매퍼                                                                                                                                    |
| 요청 한도       | `http/inquiries.rate-limits.ts`                                      | `InquiryRateLimits`                                   | `defineRateLimits({ submit: { limitPerMinute } })`는 이 파일에서만(`aido/rate-limit-location`), 라우트는 `@RateLimit(…)`                                                      |
| 로그·경보·오류  | `memos.log-events.ts`·`weather-reports.alerts.ts`·`memos.errors.ts`  | `MemoLogEvent`·`WeatherReportAlerts`·`memoNotFound()` | 로그 상수는 이벤트 이름 상수와 겹치지 않게                                                                                                                                    |

- 메모·프리미엄 이름은 실제 코드다: [notes/memos](../../src/modules/notes/memos), 테스트 [fixture](../../test/fixtures/notes/memo.fixture.ts)·[InMemory 저장소](../../test/doubles/notes/in-memory-memo.repository.ts)·[계약](../../test/contracts/notes/memo-repository.contract.ts).
- 허용하는 역할 접미사는 루트 [`.ls-lint.yml`](../../../../.ls-lint.yml)의 `apps/api/src/modules/*` 목록 하나다. 목록에 없는 다중 점 접미사(`memo.record.ts`)와 접미사 없는 `.ts`는 ls-lint가 막는다. `.policy`는 `<vendor>-outbound.policy.ts`에만 쓴다.
- `.tsx`와 React는 메일 템플릿 폴더(`notification/email-messages/infrastructure/templates`)에만 둔다. 메일은 `<이름>.email.tsx`, 공용 부품은 접미사 없는 `.tsx`, `@nestjs/mail` 메일 클래스는 `.mail.ts`다(ls-lint, dependency-cruiser `react-only-in-email-templates`).
- 구현은 기술 접두사(`DrizzleMemoRepository`, `InMemoryMemoRepository`)로 짓고 `Impl`을 쓰지 않는다.
- `Manager`·전달 전용 Facade·`TodoService` 같은 만능 이름으로 역할을 감추지 않는다. 행동 하나가 UseCase 하나다.
- 라이브러리와 겹치는 이름(`HttpService`·`CacheService`·`Logger`)을 새로 만들지 않는다(`CacheStorePort`, `requestVendorJson`).

## slice·Module·공개 면

- slice 폴더는 그 slice Aggregate 이름의 kebab 복수형이다(`Memo` → `memos`, `TodoComment` → `todo-comments`). Aggregate 이름은 [용어집](../glossary.md)의 코드 이름이고, DB 테이블 이름이 달라도 Drizzle 상수는 Aggregate를 따른다(`friendship = pgTable("Follow", …)`, 생성 migration 없음).
- Module은 세 종류만 둔다: 기능 `<context>-<slice>.module.ts`, 다른 Context가 쓰는 Port만 내보내고 아무것도 import하지 않는 `<context>-<slice>-queries.module.ts`(좁은 쓰기 포트 포함, UseCase·controller·서비스 없음), 관리자 HTTP `<context>-<slice>-admin.module.ts`. 순환은 포트를 `-queries`로 옮겨 없앤다.
- 공개 면은 slice당 `<context>-<slice>.public.ts` 하나다. [아래층 Context](structure.md#context-층)가 쓰거나 그 public을 import하면 파일 순환이 될 때만 `-queries` Module·Port·Read Model·조회 조각·id VO·발행 이벤트 계약(zod만 import하는 `domain/<noun>-published-events.constants.ts`)만 다시 내보내는 `<context>-<slice>-queries.public.ts`를 더 둔다(`planning-todos-queries.public.ts`). Context 루트에는 `<context>.module.ts`만 둔다. 이 절의 모양은 [아키텍처 테스트](../../test/architecture/slice-shape.spec.ts)가 본다.
- presentation의 Controller·DTO·응답 매퍼 이름은 HTTP 자원(경로·DTO component id가 계약)을 따르고, domain·application은 Aggregate 이름을 따른다(voice `voice-digests` slice의 `VoiceNoteController`는 `/v1/voice-notes` 자원 이름이다).
- HTTP 버전은 폴더(`http/v2/`)로만 나눈다. 클래스(`WeatherReportController`)·Swagger 태그·상수 이름에 버전을 넣지 않고, 버전 폴더끼리 import하지 않는다(공용은 버전 밖 `presentation/http/`).

## Repository 메서드

| 접두사              | 반환        | 비고                                                                        |
| ------------------- | ----------- | --------------------------------------------------------------------------- |
| `find*`             | `T \| null` | 캐시 miss도 `null`(`undefined` 금지)                                        |
| `list*`             | `T[]`       | 키로 묶은 결과는 `ReadonlyMap`·`ReadonlySet`도 `list*`다. 빈 결과는 빈 묶음 |
| `count*`            | `number`    |                                                                             |
| `exists*`           | `boolean`   |                                                                             |
| `nextId()`          | Id VO       | 묶음은 `nextIds(count)` 한 쿼리                                             |
| `save(aggregate)`   | `void`      | insert-or-update                                                            |
| `delete(aggregate)` | `void`      |                                                                             |

집합 원자 연산은 업무 이름(`shiftSortOrders`)으로 짓는다. Aggregate 없이 작업 행을 옮기는 작업 원장 저장소도 같다([영속성](persistence.md#repository와-reader)). `-1` 같은 sentinel 대신 `null`을 쓴다. Repository는 로그·enqueue·캐시 정리를 하지 않는다(부수효과는 UseCase에 보이게).

## 용어

- 쓰기 모델은 Entity·Aggregate·VO, 조회 결과는 Read Model, HTTP는 Dto 세 용어만 쓴다. `record`·`model`·`view`·`types`를 같은 뜻으로 쓰지 않는다. `*.read-model.ts`가 내보내는 타입은 `ReadModel`로 끝나고 application 타입 이름은 `Record`·`Row`·`View`·`Snapshot`으로 끝나지 않는다(`aido/read-model-suffix`).
- Entity를 평범한 값으로 꺼내는 메서드는 `toPrimitives()`, 타입은 `<Noun>Primitives`다. `snapshot`은 이벤트 소싱의 저장 사본과 헷갈려 쓰지 않는다. Temporal 값은 불변이라 primitives에 그대로 둔다.
- 순수 판단 함수 모음은 `*.domain-service.ts`다. `policy`는 바깥 호출 정책(`<vendor>-outbound.policy.ts`)에만 쓴다.

## 비공개 멤버는 `#`

- 비공개 필드·메서드·getter는 모두 `#`이다. TS `private`·`public` 키워드와 생성자 파라미터 프로퍼티(`constructor(private readonly x)`)를 쓰지 않는다.
- Nest가 주입하는 의존성도 `readonly #x` 필드에 생성자에서 대입한다. DI는 생성자 파라미터 타입만 본다.
- `protected`는 `shared/domain/model` 베이스 클래스의 확장점(`props`, `raise`)과 그 `override` 재정의에만 허용한다.
- 강제(src·test·scripts 전체): TS `erasableSyntaxOnly: true`(파라미터 프로퍼티·TS `enum` 컴파일 오류), oxlint `typescript/parameter-properties`(`prefer: "class-property"`), `private`·`public`·`protected` 키워드 검사(Oxlint `aido/no-member-accessibility`). 정적 비공개 멤버는 Nest 데코레이터 클래스에 쓸 수 없어 모듈 함수·상수로 뺀다.

## 없음의 모양

비교와 `== null` 규칙은 [nullish](../../../../docs/conventions/nullish.md)다. 층별 모양은 다음으로 고정한다.

| 층                                      | 없음                                     |
| --------------------------------------- | ---------------------------------------- |
| Domain props·Repository 반환·Read Model | `null`                                   |
| 함수 선택 인자·Command의 생략 가능 필드 | `?:`(undefined)                          |
| HTTP 응답                               | 계약의 `.nullable()`(필드를 빼지 않는다) |
| PATCH 입력                              | `undefined`는 미제공, `null`은 초기화    |

## 변수·상수

- 단위 접미사(`timeoutMs`, `ttlSeconds`), boolean은 `is/has/can/should`, 컬렉션은 복수형, id는 `memoId`. `data`·`info`·`item` 같은 뭉뚱그린 이름을 쓰지 않는다.
- 시간대는 계약·DB·도메인·변수 모두 `timezone`(타입·클래스 `Timezone`, 상수 `_TIMEZONE`, 파일 `timezone-*`)이다. `timeZone`은 외부 API가 그 키를 정한 곳(`Intl.DateTimeFormat`·Temporal 옵션 `timeZone`, `timeZoneId`·`getTimeZoneTransition`, PostgreSQL `TimeZone` 설정)과 출시 앱이 받는 오류 details 키(`invalidTimezone`의 `{ field: "timeZone" }`)에서만 쓴다. 앱도 같은 규칙이다.
- 축약어를 쓰지 않는다: `ctx` → `timezoneContext`, `tx` → `transaction`, `req`·`res` → `request`·`response`, `err`·`e` → `error`, `val` → `value`, `args`·`opts` → `parameters`·`options`, `cb`·`fn` → 역할 이름, `repo`·`svc`·`msg`·`idx`·`tmp` → 풀어 쓴 이름. 반복 인덱스 `index`와 업계 고유명(`id`·`url`·`ip`·`jwt`)은 이름 그대로다. 배포된 DTO·DB·payload 이름은 바꾸지 않는다(코드 `seriesId` ↔ DB `recurrenceGroupId`).
- 상수는 `UPPER_SNAKE`이고 단위를 이름에 넣는다. 매직 넘버를 쓰지 않는다.

| 종류                                 | 위치                                                  |
| ------------------------------------ | ----------------------------------------------------- |
| 서버·앱 공통 값(한도·enum 튜플·플랜) | `@aido/api/vocabulary`                                |
| 한 slice의 업무 숫자                 | `domain/<slice>.constants.ts`                         |
| 인프라 튜닝(TTL·배치·폴링·타임아웃)  | 그 어댑터 옆 `*.constants.ts` 또는 `defineQueue` 정의 |
| 운영에서 바꾸는 값                   | env([설정](../configuration.md))                      |
| 잠금·캐시 키                         | `<slice>.lock-keys.ts`, `<noun>.keyspace.ts`          |

## 공유 값은 한 곳에서 선언한다

| 값의 성격                              | 선언 한 곳                               | 유도                                                              |
| -------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| 앱·서버가 함께 아는 값(상태·종류·언어) | `@aido/api/vocabulary`의 `as const` 튜플 | `(typeof X)[number]`, `z.enum(X)`, `pgEnum("Name", X)`, 앱 import |
| 서버만 아는 업무 값                    | slice `domain/<slice>.constants.ts` 튜플 | 같은 방식. 손으로 쓴 리터럴 유니온 금지                           |
| 서버 설정 값                           | config schema 안 튜플                    | 같은 방식(예: `ADMIN_NOTIFIER_PROVIDERS`)                         |
| 외부 공급자 값                         | `*.wire.ts` Zod                          | `z.infer`                                                         |
| HTTP 요청·응답                         | `@aido/api` 계약 Zod                     | 파싱 전 `z.input`, 파싱 후 `z.output` 또는 `z.infer`              |
| DB 행                                  | Drizzle 테이블                           | `$inferSelect`/`$inferInsert`                                     |

- `pgEnum`은 튜플로만 선언한다. 리터럴 배열 `pgEnum`은 Oxlint `aido/no-pg-enum-literal`이 막는다. 튜플의 값 목록·순서는 DB enum과 같아야 하고 `db:generate`가 빈 diff여야 한다. 계약 튜플과 순서만 다르면(`AccountProvider`) 소유 slice에 DB 순서 튜플을 두고 `satisfies`로 같은 값만 담게 한다.
- 유도하는 모양과 값이 같아도 합치지 않는 경우는 [상수와 enum](../../../../docs/conventions/ownership.md#상수와-enum)이다.
- vocabulary에는 Zod를 넣지 않는다. 도메인 모델은 계약·DB 타입과 독립이고 변환은 매퍼 한 곳이다.

### 경계마다 필요한 타입

- 직접 설계한 Command·Query·ReadModel·Props·Dependencies는 `interface`와 `readonly`로 선언한다. 추론한 타입, 유니온, 튜플, `Pick`처럼 조합한 결과는 `type`을 쓴다. 상태와 행동은 [도메인 모델](domain-modeling.md)에 둔다.
- 주입 토큰은 런타임 값이 있는 `abstract class`다. UseCase는 실제로 호출하는 메서드만 `Pick`으로 받는다. Nest 조립에 쓰는 토큰은 값으로 import한다.
- HTTP 검증이 끝나면 업무 입력에 필요한 필드만 선택한다. 가입 시 선택 동의의 기본값은 계약에서 적용하고 비밀번호 확인은 검증에서 끝낸다. 응답에 변환이 있으면 서버가 보내는 원문과 앱이 읽은 결과를 구별한다.
- 검증 규칙은 같은 의미일 때만 `.shape`·`.pick()`·`.omit()`으로 재사용한다. 원본에 교차 검사가 있으면 `.safeExtend()`로 보존하고 오류 경로를 확인한다.
- Drizzle 추론은 저장 매퍼에서 끝낸다. 부분 조회는 선택한 열에서 타입을 유도한다. JSONB의 `$type`은 실행 중 데이터를 검증하지 않으므로 과거 형식도 읽는 저장 스키마를 둔다.

## 서버에서 지키는 코드 규칙

- UseCase는 "잠금 → 읽기 → 도메인 행동 → 저장 → 발행"이 위에서 아래로 읽히게 쓴다. SQL·SDK는 어댑터에 둔다.
- 클래스 멤버는 static 팩토리 → 필드 → 생성자 → public getter → public 메서드 → `#` 비공개 getter·메서드 순서다(`aido/member-order`).
- 인자는 3개 이하다. 넘으면 이름 붙은 객체 하나로 받는다. Nest가 채우는 것(데코레이터 클래스의 생성자, `@Param()`·`@Body()`처럼 데코레이터를 단 인자)은 세지 않는다(`aido/max-params`). 함수는 80줄, 파일은 400줄 이하다(`max-lines-per-function`·`max-lines`). 데이터 목록인 문구 카탈로그(`*.messages.ts`)와 DB schema(`platform/database/schema/`)만 뺀다. 라이브러리 인터페이스가 정한 인자는 `...[key, ttl]: Parameters<ThrottlerStorage["increment"]>`처럼 그 타입으로 받는다.
- v1·v2 응답은 각 버전 매퍼에서 만든다. 버전·권한 분기를 한 함수에 섞지 않는다.
- 계층을 그대로 통과하는 인자(tx·userId 드릴링)는 CLS·Command 객체로 없앤다.
- 재발명하지 않는다: es-toolkit(`groupBy`·`keyBy`·`chunk`·`isEqual`·`retry`·`clamp`·`orderBy`·`maxBy`·`sample`), ts-pattern, Zod, Temporal. `JSON.stringify` 비교는 `isEqual`로, 직접 짠 재시도 루프는 `retry` 또는 pg-boss 재시도로 바꾼다.
- 운영 코드(`apps/api/src`·`packages/api/src`, spec 제외)는 `switch`를 쓰지 않는다(`aido/no-switch-statement`). 정렬은 제자리 `.sort` 대신 `orderBy`·`sortBy`, 비교 함수가 필요하면 `toSorted`다. `replaceAll`·`slice`·`for…of`·펼침·`Set#has`는 Oxlint `unicorn/*`가 강제한다.
- 서버에서 남길 주석 이유의 예: 잠금 순서, Required UoW, 재시도·멱등, 오류 우선순위, 구 앱 호환.

## 리뷰할 때 묻는 말

- `true`를 알려면 주석을 읽어야 하나
- `if` 조건이 기록하거나 보내나
- 파일 이름의 역할과 하는 일이 같나
- 새 값이 늘면 모든 표가 컴파일에 실패하나
- 함께 맞아야 하는 한도를 두 번 계산하나
- `catch`가 오류 종류를 남기나
- 주석이 표에 있는 시각이나 숫자를 되풀이하나

## Nest 공식 패키지 판단

| 패키지                                              | 판단      | 이유                                                                                 |
| --------------------------------------------------- | --------- | ------------------------------------------------------------------------------------ |
| `@nestjs/http-client`                               | 사용      | named client, `retry: false`(재시도 층 하나), 응답은 `*.wire.ts`로 직접 검증         |
| `@nestjs/i18n`                                      | 사용      | [다국어](../i18n.md)                                                                 |
| `@nestjs/mail`                                      | 사용      | 설정만으로 공급자 전환, 언어별 템플릿, `idempotencyKey`                              |
| `@nestjs/config`                                    | 사용      | namespace 설정([설정](../configuration.md))                                          |
| `@nestjs/drizzle`                                   | 사용      | `DatabaseModule`이 Pool 수명주기를 맡긴다. 트랜잭션은 `@nestjs-cls/transactional`    |
| `@nestjs/event-emitter`                             | 사용      | 커밋 뒤 in-process 전달([작업과 이벤트](jobs-and-events.md))                         |
| `@nestjs/outbox`·`@nestjs/cache-manager`            | 쓰지 않음 | pg-boss 트랜잭션 enqueue가 이미 아웃박스, Keyv에 패턴 삭제 없음(`lru-cache` 사용)    |
| `@nestjs/schedule`·`@nestjs/cqrs`·`@nestjs/observe` | 쓰지 않음 | 메모리 cron은 중복·유실, 버스가 호출 경로를 숨김, 별도 APM 필요                      |
| `@nestjs/throttler`                                 | 사용      | 전역 `UserAwareThrottlerGuard`, 한도는 slice `*.rate-limits.ts`                      |
| `@nestjs/platform-node`                             | 사용      | Nest 12.3+ 권장·13 기본 어댑터. 만들기·옵션은 `platform/http/http-adapter.ts` 한 곳. |

0.0.x 공식 패키지는 catalog에 정확히 고정하고 사용처를 어댑터 한 파일로 가둔다.
