# 서버 구조

Context·slice를 만들 때, 레이어 의존·공개 면·포트·트랜잭션 소유를 정할 때 읽는다. 이름은 [이름 사전](conventions.md), 모델 규약은 [도메인 모델](domain-modeling.md), 새 기능 순서는 [새 기능 추가](../new-feature.md), 공통 코드 규칙은 [루트 AGENTS](../../../../AGENTS.md#공통-코드-규칙)에 있다.

## 흐름과 레이어

Aido 서버는 PostgreSQL 하나를 쓰는 모듈러 모놀리스다. Bounded Context가 업무를 소유하고, Context 안의 기능(slice) 하나가 Nest Module 하나다.

```text
HTTP → Guard/Interceptor → Controller → UseCase → Domain 행동 + Port
                                                              ↑ 구현
                                       Infrastructure → DB·pg-boss·cache·공급자
```

| 위치             | 소유하는 책임                                                                       |
| ---------------- | ----------------------------------------------------------------------------------- |
| `domain`         | 상태 전이, 값 검증·불변성, 순수 업무 판단(Entity·VO·도메인 서비스)                  |
| `application`    | UseCase 흐름·권한·트랜잭션 조정, Port(abstract class), Read Model, 문구 카탈로그 키 |
| `infrastructure` | ORM·pg-boss·cache·SDK I/O, 행 ↔ 도메인 변환, 공급자 wire 검증                       |
| `presentation`   | HTTP DTO 검증, DTO → Command 변환, 응답 매핑·문구, Swagger                          |
| slice 루트       | Module, `*.providers.ts`(포트 바인딩 + UseCase 조립), `*.public.ts`, `*.config.ts`  |
| `platform`       | Nest 실행 기술: database, jobs, events, http, logging, config, cache, di            |
| `shared`         | 도메인 베이스 클래스·공용 식별자·시간, 공용 Port·`ApplicationException`·CursorPage  |

녹음 파일은 서버로 오지 않는다. 기기가 글자로 바꾸고 서버는 글자만 받으며 전사를 저장하지 않는다.

## 폴더 구조

[새 기능 추가](../new-feature.md)에서 생성기 사용 순서를 확인한다. [생성기](../../../../turbo/generators/config.ts)가 만드는 기본 파일과 [이름 사전](conventions.md)을 따른다. 기존 기능을 고칠 때는 아래 구현에서 시작한다.

기능 하나의 기본 위치는 `src/modules/<context>/<slice>/`다. `domain/`은 동작과 상태, `application/`은 UseCase와 포트, `infrastructure/`는 구현, `presentation/http/v<n>/`은 버전별 HTTP를 담는다.

| 질문                           | 구현                                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 할 일 하나가 언제 바뀌는가     | [Todo](../../src/modules/planning/todos/domain/todo.aggregate.ts)                                                                                                                                                  |
| 생성 요청은 어디서 처리하는가  | [CreateTodoUseCase](../../src/modules/planning/todos/application/use-cases/create-todo.use-case.ts)                                                                                                                |
| 저장 방식을 어디서 바꾸는가    | [TodoRepositoryPort](../../src/modules/planning/todos/application/ports/todo.repository.port.ts) · [DrizzleTodoRepository](../../src/modules/planning/todos/infrastructure/persistence/drizzle-todo.repository.ts) |
| 다른 기능에 어떤 동작을 여는가 | [PlanningTodosModule](../../src/modules/planning/todos/planning-todos.module.ts) · [공개 진입점](../../src/modules/planning/todos/planning-todos.public.ts)                                                        |

- slice 기준은 "Aggregate Root 하나 = slice 하나"이고 폴더는 그 Aggregate 이름의 kebab 복수형이다. 읽기만 하는 slice는 두지 않는다([도메인 모델](domain-modeling.md#원칙)).
- 버전은 HTTP 경계(`presentation/http/v<n>/`, `@aido/api/contracts/<resource>/v<n>/`)에만 둔다. Application·Domain에는 버전이 없다.
- AppModule은 `<context>.module.ts`(`<Context>Module`)만 import한다. slice Module을 AppModule에 직접 넣지 않는다.
- presentation은 계약을 `@aido/api/contracts/<resource>/v<n>` 경로로 import한다. 루트 `@aido/api`는 쓰지 않는다.

Context별 업무와 상태는 [용어집](../glossary.md), 실제 의존 순서는 [계층 설정](../../.dependency-cruiser.cjs)의 `CONTEXT_LAYERS`에서 확인한다.

## 의존 규칙과 강제

```text
presentation → application → domain        infrastructure → application(ports) / domain
다른 Context → 역할별 공개 계약           shared/* → 어떤 module도 모름
Nest Module → 다른 Context의 slice Module
같은 Context의 다른 slice → infrastructure를 뺀 파일
```

| 규칙                                                                                                                                                                                                                                           | 강제                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain은 Nest·ORM·SDK·platform을 모른다. `@aido/api`는 `/vocabulary`·`/errors`만. Application은 infrastructure·presentation·SDK·platform·계약을 모른다                                                                                         | oxlint `no-restricted-imports` overrides(`oxlint.config.mts`)                                                                                                                                                                                                                                                                                                                      |
| 다른 Context는 역할별 공개 파일로 접근하고 Nest Module만 다른 slice Module을 직접 가져온다                                                                                                                                                     | dependency-cruiser `cross-context-only-via-public`·`compose-contexts-through-slice-modules`                                                                                                                                                                                                                                                                                        |
| 업무 계층과 업무 공개 계약에서 타입·재수출을 따라가도 구현을 불러오지 않는다                                                                                                                                                                   | dependency-cruiser `business-cannot-reach-implementation`                                                                                                                                                                                                                                                                                                                          |
| SQL은 영속 어댑터, HTTP는 HTTP 경계에서만 가져온다                                                                                                                                                                                             | dependency-cruiser `persistence-public-only-in-persistence`·`http-public-only-in-http`                                                                                                                                                                                                                                                                                             |
| 같은 Context의 다른 slice는 domain·application·presentation·Module을 정의한 파일에서 import할 수 있다. 그 slice의 infrastructure는 import하지 않는다                                                                                           | dependency-cruiser `same-context-slice-not-to-infrastructure`                                                                                                                                                                                                                                                                                                                      |
| 다른 Context의 테이블을 import하거나 `db.query.<table>`로 읽지 않는다(소유 Context의 조회 조각·포트만)                                                                                                                                         | Oxlint `aido/no-foreign-context-table`                                                                                                                                                                                                                                                                                                                                             |
| `@aido/api`는 subpath(`contracts/<x>/v<n>`·`vocabulary`·`common`·`errors`)로만 import한다                                                                                                                                                      | dependency-cruiser `aido-api-subpath-only`                                                                                                                                                                                                                                                                                                                                         |
| presentation은 infrastructure 구현·상수를 import하지 않는다                                                                                                                                                                                    | dependency-cruiser `presentation-not-to-infrastructure`                                                                                                                                                                                                                                                                                                                            |
| HTTP 버전 폴더(`presentation/http/v<n>`)끼리 import하지 않는다. 계약 v1은 v2를 import하지 않는다(v2가 v1을 넓히는 것은 된다)                                                                                                                   | dependency-cruiser `version-folders-independent` + `no-restricted-imports`(`newerContract`)                                                                                                                                                                                                                                                                                        |
| Drizzle은 `infrastructure/persistence`에만 둔다                                                                                                                                                                                                | dependency-cruiser `drizzle-only-in-persistence`                                                                                                                                                                                                                                                                                                                                   |
| 저장소·매퍼는 로그·캐시·작업 등록·이벤트 발행을 하지 않는다                                                                                                                                                                                    | dependency-cruiser `persistence-no-side-effects` + `no-restricted-imports`(`repositoryLogger`)                                                                                                                                                                                                                                                                                     |
| ai-assistance `ai-generations`는 그것을 쓰는 slice를 모른다(`shared`만)                                                                                                                                                                        | dependency-cruiser `ai-generations-knows-no-consumer`                                                                                                                                                                                                                                                                                                                              |
| 파일·Module 순환 금지(타입만 도는 순환 포함), `forwardRef(` 0건                                                                                                                                                                                | `import/no-cycle` + dependency-cruiser `no-circular` + `no-restricted-imports`(`forwardRef`)                                                                                                                                                                                                                                                                                       |
| 아래층 Context는 위층의 기능 Module에 닿지 않는다([Context 층](#context-층))                                                                                                                                                                   | dependency-cruiser `context-layer-1`~`8`(`-not-to-upper-module`)                                                                                                                                                                                                                                                                                                                   |
| 조회용 공개 파일(`-queries.module.ts`·`-queries.public.ts`)은 기능 Module에 닿지 않는다                                                                                                                                                        | dependency-cruiser `queries-face-is-a-leaf`                                                                                                                                                                                                                                                                                                                                        |
| platform은 업무 slice를 모른다. DB schema가 읽는 domain의 `*.constants.ts`·`*.vo.ts`와 health의 `@Public`만 예외고, DB enum의 원본은 다른 파일을 import하지 않는다                                                                             | dependency-cruiser `platform-knows-no-module`·`db-enum-source-is-leaf`                                                                                                                                                                                                                                                                                                             |
| 폴더·파일 접미사. 역할 접미사는 사전의 하나만(`.spec`은 그 뒤에만)                                                                                                                                                                             | ls-lint(`.ls-lint.yml`)                                                                                                                                                                                                                                                                                                                                                            |
| 비공개 멤버는 `#`, 파라미터 프로퍼티 금지                                                                                                                                                                                                      | oxlint `typescript/parameter-properties` + `aido/no-member-accessibility`                                                                                                                                                                                                                                                                                                          |
| 코드 예외는 `*.errors.ts`의 이름 있는 생성 함수에서만 만든다                                                                                                                                                                                   | oxlint `aido/no-inline-coded-exception`                                                                                                                                                                                                                                                                                                                                            |
| 안 쓰는 파일·export·의존성 0                                                                                                                                                                                                                   | knip(`check:unused`)                                                                                                                                                                                                                                                                                                                                                               |
| 재수출은 [공개 면](#공개-면과-재수출)의 진입 파일만. barrel `index.ts` 금지                                                                                                                                                                    | oxlint `aido/no-barrel-file`·`aido/no-re-export`                                                                                                                                                                                                                                                                                                                                   |
| slice마다 Aggregate Root 하나·폴더 이름·Module과 public 이름·Context 루트·`shared`(Aggregate·UseCase 없음)·`-queries` Module과 public 모양·저장 Aggregate의 `<Aggregate>Id`·구체 Reader 금지·포트의 파일명·포트 `find`/`list`/`get` 반환 모양  | 아키텍처 테스트 [slice-shape.spec.ts](../../test/architecture/slice-shape.spec.ts)                                                                                                                                                                                                                                                                                                 |
| Aggregate 모양·UseCase `execute` 하나·포트 id VO·`find*`의 `T \| null`·`reserve*`의 이름 있는 결과(`boolean` 금지)·매퍼와 로그 이벤트 파일의 순수 함수·멤버 순서·인자 3개·함수 80줄·파일 400줄·오류 클래스 위치·Read Model 이름·요청 한도 위치 | oxlint `aido/aggregate-shape`·`aido/use-case-single-execute`·`aido/port-id-value-object`·`aido/port-return-shape`·`aido/pure-role-files`·`aido/member-order`·`aido/max-params`·`max-lines-per-function`·`max-lines`·`aido/error-class-location`·`aido/read-model-suffix`·`aido/rate-limit-location`(모두 error, 예외 옵션은 도메인 이벤트 포트의 `technicalIds: ["eventId"]` 하나) |
| 타입 검사는 `src`만 읽는다. `#api/*`가 낡은 `dist`로 빠지지 않는다                                                                                                                                                                             | `apps/api/package.json` `imports`의 `"types": ["./src/*.ts", null]`(TypeScript는 `null`에서 멈추고 Node는 `types`를 읽지 않는다)                                                                                                                                                                                                                                                   |

- 규칙은 모든 Context에 같은 세기로 걸리고 위반 기준선을 두지 않는다. 아키텍처 테스트는 이유를 적은 `DOCUMENTED_EXCEPTIONS`가 실제 위반과 같아야 통과하고(새 위반도, 고친 뒤 남은 항목도 실패), dependency-cruiser는 기준선 없이 돈다. Drizzle은 영속성 폴더에서만 사용한다. 시간대 조회처럼 캐시가 필요한 읽기는 어댑터가 Reader를 감싼다. 새 위반은 목록에 더하지 않고 코드를 고친다.
- 다른 Context의 테이블을 직접 읽거나 쓰지 않는다. 소유 Context가 public으로 연 조회·쓰기 포트를 쓴다(예: planning `planning-todos-queries.public.ts`의 `TodoScheduleReaderPort`, 댓글 수를 바꾸는 [TodoEngagementCounterPort](../../src/modules/planning/todos/application/ports/todo-engagement-counter.port.ts)). 목록을 한 SQL로 골라야 하면 소유 Context가 `infrastructure/persistence/<noun>.query-fragment.ts`의 순수 Drizzle 조건·서브쿼리 함수를 `-persistence.public.ts`로 연다. 다른 Context의 영속 어댑터만 그 함수를 조합한다([구독 유효 기간](../../src/modules/billing/subscriptions/billing-subscriptions-persistence.public.ts)).
- 양방향 Module 의존이 필요해 보이면 소유 Context가 좁은 Port를 public으로 열고, 반대 방향은 [이벤트](jobs-and-events.md)로 바꾼다. 다른 Context가 읽는 포트는 아무것도 import하지 않는 `<context>-<slice>-queries.module.ts`에 두어 무거운 Module을 끌어오지 않고 순환을 없앤다. 그 밖의 용도로 Module을 쪼개지 않는다.
- `-queries` Module은 import 없이 Port만 내보낸다. 같은 트랜잭션에서 써야 하는 좁은 쓰기 포트(access `FeatureGranterPort`, notification `NotificationEventQueuePort`)도 Port면 된다. UseCase·controller·서비스는 내보내지 않고 controller를 두지 않는다.
- 포트가 abstract class라 런타임 import가 생긴다. ESM에서는 순환이 부팅 실패로 드러나므로 앱 부팅 E2E(Health)로 확인한다.

### Context 층

위층은 아래층의 `*.public.ts`를 부른다. 아래층이 위층의 값을 쓰거나 위층에 일을 넘겨야 하면 위층의 `-queries.public.ts`만 부른다. 가입·내 정보·탈퇴·이용 한도처럼 여러 Context를 모아 한 요청을 끝내는 slice(`COMPOSER_SLICES`)는 층 검사에서 뺀다. 위층의 id VO를 포트에 쓰면 타입만으로 순환할 수 있어, `-queries.public`이 열지 않은 id는 자기 VO로 둔다(notification의 `SentNudgeId`·`SentCheerId`).

## 공개 면과 재수출

호출자가 생긴 계약만 이름을 적어 공개한다. 조립은 `*.module.ts`를 직접 가져온다. `export *`와 새 barrel `index.ts`는 쓰지 않는다.

| 진입 파일                                                | 규칙                                                                                                                    |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| slice `<context>-<slice>.public.ts`                      | 업무 포트·도메인 값·Read Model·발행 이벤트 계약. Nest 조립·저장 구현·HTTP와 분리한다                                    |
| slice `<context>-<slice>-queries.public.ts`              | 아래층이나 순환이 생기는 쪽이 쓰는 포트·Read Model·id VO·발행 이벤트 계약만 연다                                        |
| slice `<context>-<slice>-persistence.public.ts`          | 소유 테이블을 직접 노출하지 않고 조합 가능한 `*.query-fragment.ts`만 연다                                               |
| slice `<context>-<slice>-http.public.ts`                 | HTTP 전용 데코레이터·Guard·응답 변환만 연다                                                                             |
| `@aido/api` package exports 진입 파일                    | `packages/api/package.json` `exports`의 `/common`·`/errors`·`/vocabulary`·`/contracts/<x>/v<n>` index. 루트 진입은 없다 |
| Drizzle schema 묶음(`platform/database/schema/index.ts`) | drizzle-kit과 RQB가 schema 객체 하나를 요구해 `tables.schema.ts`가 Context별 schema를 모은다                            |

- public에는 실제 소비되는 값·타입만 둔다. 내부 UseCase·구현 Repository·테스트 helper를 내보내지 않는다. 다른 Context가 실행하는 동작은 소유자의 포트로 공개한다. 구현 UseCase가 포트를 구현하고 소유 Module에서 `useExisting`으로 같은 인스턴스를 주입한다. 같은 Context 안에서만 쓰는 UseCase는 직접 참조한다. 포트 파일이 도메인 타입이나 계약 타입을 다시 내보내지 않는다. 쓰는 쪽이 원래 파일을 import한다.

## Application 규약

- **UseCase**: Nest decorator 없는 순수 클래스, `execute(command)` 하나. 생성자 객체로 의존성을 받아 `readonly #dependencies`에 둔다. 의존성 타입은 `Pick<Port, "…">`로 좁힌다. 반환은 Entity 또는 Read Model이고 응답 문구·계약 타입은 presentation 매퍼가 만든다.
- **매퍼**: `application/*.mapper.ts`는 값을 다른 모양으로 바꾸는 순수 함수만 둔다(예: [email-message.mapper.ts](../../src/modules/notification/email-messages/application/email-message.mapper.ts)). 조회·발송·커밋 뒤 작업처럼 기다리는 일은 UseCase다. `*.log-events.ts`도 같다(`aido/pure-role-files`).
- **Port**: abstract class가 포트이자 DI 토큰이다. Symbol 토큰·`@Inject(TOKEN)`·interface와 token 짝, 옛 이름을 같은 인스턴스로 잇는 `useExisting` 별칭을 두지 않는다. Symbol 토큰은 업무 포트가 아닌 platform의 라이브러리 client(`DRIZZLE`·`PG_BOSS_CLIENT`·`REDIS_COMMAND_CLIENT`)에만 이유 주석과 함께 둔다.
- **조립**: [provideUseCase](../../src/platform/di/provide-use-case.ts)`(UseCase, { key: PortClass })`가 키 누락·토큰 타입 불일치를 컴파일 오류로 만든다. 로거 자리는 `loggerFor(UseCase)`(Nest `Logger`, 실제 출력은 nestjs-pino)다. 단언은 helper 안 1곳만 이유 주석과 함께 둔다.

```ts
// modules/notes/memos/notes-memos.providers.ts (발췌)
export const NOTES_MEMOS_PROVIDERS = [
  { provide: MemoRepositoryPort, useClass: DrizzleMemoRepository },
  provideUseCase(CreateMemoUseCase, {
    unitOfWork: UnitOfWorkPort,
    mutationLock: MutationLockPort,
    memoRepository: MemoRepositoryPort,
    clock: ClockPort,
    logger: loggerFor(CreateMemoUseCase),
  }),
] satisfies Provider[];
```

- **Clock**: `ClockPort.now(): Temporal.Instant`(운영 `SystemClock`, 테스트 `FixedClock`). Domain·UseCase에서 `new Date()`·`Date.now()`를 쓰지 않는다(Oxlint `aido/no-clock-read`. 걸린 시간을 재는 `performance.now()`는 된다).
- **페이지네이션**: Application은 `shared/application/cursor-page.ts`의 `CursorPage<TItem, TCursor>`와 순수 함수 `toCursorPage` 하나를 쓴다. 클래스·DI로 감싸지 않는다.

## 트랜잭션과 외부 작업

- 경계는 `UnitOfWorkPort.run`이고 Repository·Reader가 CLS의 활성 트랜잭션을 읽는다. tx를 인자로 넘기지 않는다.
- 같은 사용자의 상태를 여러 요청이 바꾸는 흐름(한도·보상·구독)은 UoW 안에서 `MutationLockPort.acquire(keys)`(PostgreSQL advisory xact lock)로 잠그고 최신 상태를 다시 읽는다. 잠금 키는 slice의 `<slice>.lock-keys.ts`에 두고, 다른 Context와 같은 잠금을 잡아야 하면 소유 slice가 public으로 연다(문자열 값은 운영 계약).
- Aggregate `save()`가 행의 여러 컬럼을 함께 쓰면, 그 Aggregate를 바꾸는 UseCase는 모두 같은 잠금을 잡은 뒤 읽는다. 하나라도 다른 키를 잡거나 잠그지 않으면 늦게 저장한 쪽이 먼저 저장한 변경을 덮어쓴다(예: `MemoLockKeys.existingMemo`).
- 외부 AI·푸시·메일 I/O는 트랜잭션 밖이다. 커밋 뒤 작업은 `AfterCommitTaskRegistryPort.register`(캐시 정리 전용)다. 상태를 바꾸는 후속 작업은 [같은 트랜잭션 enqueue](jobs-and-events.md)다.

```text
필요한 외부 조회
UoW: 잠금 → 최신 자격·상태 확인 → 도메인 행동 → 저장 → 같은 트랜잭션 enqueue·publish
commit → 캐시 정리
```

사례: [CreateMemoUseCase](../../src/modules/notes/memos/application/use-cases/create-memo.use-case.ts)(정렬 잠금 아래 한도 확인·저장), [CreateTodoUseCase](../../src/modules/planning/todos/application/use-cases/create-todo.use-case.ts)(카테고리·정렬 잠금 아래 생성, 커밋 뒤 알림·캐시), [GenerateReportUseCase](../../src/modules/ai-assistance/ai-reports/application/use-cases/generate-report.use-case.ts)(AI 호출 전후로 자격 재확인), [ReconcilePushReceiptsUseCase](../../src/modules/notification/push-dispatches/application/use-cases/reconcile-push-receipts.use-case.ts)(외부 조회 밖, 기록·토큰 비활성화 한 UoW).

## 교체 가능한 포트

새 어댑터는 "어댑터 파일 + 바인딩 한 줄 + 포트 계약 테스트 통과"로 끝나야 한다. 그 밖이 바뀌면 포트 설계가 틀린 것이다. 공급자 이름은 어댑터 파일·클래스·`*.wire.ts`에만 쓴다. 환경·설정에 따라 어댑터를 고르는 규칙은 [설정](../configuration.md#공급자-선택)에 있다. 공급자·저장소·큐를 바꿀 때 닿는 곳은 아래 표다. 외부 호출 규칙은 [외부 호출](outbound.md)에 있다.

| 바꾸는 것   | 포트 → 지금 어댑터                                                                                          | 고르는 곳                                                                                     | 어댑터 말고 닿는 곳                                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 푸시        | `PushChannelPort`(채널 Strategy)·`PushChannelRegistryPort` → Expo(`ExpoPushChannelAdapter`), Map 레지스트리 | `notification-push-dispatches.providers.ts`([푸시 발송](../push-delivery.md#deliveryreceipt)) | `push-devices`의 토큰 형식 어댑터·등록 API(Expo 토큰), `PushToken.provider`, 앱의 토큰 발급                                        |
| 결제        | `StoreSubscriptionStatusReaderPort` + 번역기 → RevenueCat                                                   | `StoreSubscriptionEvent` 판별 유니온([결제](../billing.md#공급자-경계))                       | 웹훅 controller·guard, `SUBSCRIPTION_PROVIDERS`, 앱의 구매 SDK                                                                     |
| 메일        | `EmailSenderPort` → `@nestjs/mail`(Resend), Log                                                             | `EMAIL_PROVIDER`                                                                              | 없음(템플릿·큐는 그대로)                                                                                                           |
| AI          | `AiGeneratorPort` → AI SDK(Anthropic·Google·OpenAI 체인)                                                    | `AI_PROVIDER_ORDER`([AI](../ai.md))                                                           | 새 업체는 모델 단가, `AI_DATA_SHARING_CONSENT_PROVIDERS` 동의 안내 버전과 앱 안내                                                  |
| 날씨        | `WeatherReportProviderPort`·`WeatherForecastProviderPort` → WeatherKit, KMA                                 | `weather-weather-reports.providers.ts`                                                        | 출처 표시(attribution) 응답, `user-locations`의 격자 변환                                                                          |
| 캐시        | `CacheStorePort` + slice 의미 캐시 Port → lru-cache, Redis                                                  | `CACHE_TYPE`([확장](../scaling.md))                                                           | `CACHE_TYPE`은 dedup·throttle 저장소도 함께 바꾼다. slice는 그대로                                                                 |
| 큐          | `JobQueuePort` → pg-boss, `DomainEventPublisherPort` → 구독자별 작업                                        | `platform/jobs`·`platform/events`                                                             | migrate의 pg-boss 스키마, [외부 큐](jobs-and-events.md#외부-메시지-큐로-바꿀-때)는 outbox가 필요하다                               |
| ORM         | Repository·Reader Port → Drizzle                                                                            | slice `*.providers.ts` 한 줄씩                                                                | slice의 `infrastructure`, `platform/database`, `drizzle/`, 같은 트랜잭션 enqueue 다리(`platform/jobs`), `tooling/database-migrate` |
| 관리자 알림 | `AdminNotifierPort` → Discord, Log                                                                          | `ADMIN_NOTIFIER_PROVIDER`                                                                     | 없음                                                                                                                               |
| 잠금        | `MutationLockPort` → PostgreSQL advisory lock                                                               | `platform/database`                                                                           | 잠금 키 문자열은 운영 계약                                                                                                         |
| 경보·예외   | `OperationalAlertPort`·`ExceptionReporterPort` → Sentry(운영), 로그(그 밖)                                  | 배포 환경([관측](../observability.md#환경별-어댑터))                                          | 없음                                                                                                                               |

## 서버가 계산할 것

값마다 주인(서버·앱·공유 순수 규칙)과 앱이 다시 계산하지 않는 규칙은 [서버·앱 책임](../../../../docs/conventions/ownership.md) 한 곳이다. 서버에서는 판단 결과를 `kind`와 사실로 응답 매퍼가 싣고, 응답을 더하는 절차는 [HTTP 계약](http-contracts.md#출시-앱-호환-절차)이다.
