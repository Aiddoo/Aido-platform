# 이름

새 주소·칸·파일·훅·이벤트의 이름을 정할 때 읽는다. 서버·앱 공통이다. 역할 접미사와 메서드 사전은 [서버 이름 사전](../../apps/api/docs/architecture/conventions.md), 앱 폴더와 파일은 [앱 구조](../../apps/mobile/docs/architecture/structure.md#기능-폴더-골격), 업무 용어는 [서버 용어집](../../apps/api/docs/glossary.md)·[앱 용어집](../../apps/mobile/docs/glossary.md)이다.

규칙은 새 이름에만 건다. 이미 나간 이름(주소, 저장 값, 푸시, 분석)은 아래 [바꾸지 않는 이름](#바꾸지-않는-이름)대로 둔다. 검사 칸이 비면 리뷰로 본다.

## HTTP 계약

| 무엇             | 규칙                                                                                                                              | 예                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 경로             | `/v1/` 뒤에 kebab-case 복수 명사. 동작은 자원 아래 명사로 두고 동사를 쓰지 않는다                                                 | `GET /v1/weekly-achievements`, `POST /v1/todo-reminders/:todoId/snoozes` |
| 쪽 넘기기 요청   | `cursor`, `size`. 새 `limit`을 만들지 않는다                                                                                      | `?cursor=21&size=20`                                                     |
| 거르기·순서·검색 | camelCase. 거르기는 칸 이름 그대로, 순서는 `sort`에 대문자 값(`order`·`orderBy` 금지), 검색어는 `q`, 기간은 `startDate`·`endDate` | `sort=LATEST`(`TODO_COMMENT_SORT`)                                       |
| 목록 응답        | `cursorPageSchema`로 `items`와 `pagination { nextCursor, hasNext, size }`. 새 `hasMore`나 자원 이름을 단 배열을 만들지 않는다     | `weeklyAchievementListResponseSchema`                                    |
| 날짜와 시각 칸   | 순간은 `…At`, 하루는 `…Date`, 그곳의 시각은 `…LocalTime`, 기간의 끝은 `…EndsAt`이나 `expiresAt`. `…On`을 쓰지 않는다              | `joinedAt`, `scheduledLocalTime`                                         |
| 응답 낱말        | 참거짓은 `is/has/can/should`, 개수는 `…Count`나 `total…`. `status`는 저장된 생애, `state`는 이 응답을 위해 계산한 값              | `activeDayCount`, `status`, `premiumCapState`                            |
| 사람             | `{ id, name, profileImage, userTag? }`를 역할 이름 아래에 둔다. 보는 사람에 대한 사실에는 앞말을 붙이지 않는다                    | `inviter`, `isLiked`                                                     |
| 값 목록          | 상태·종류·까닭·순서는 대문자와 밑줄, 그림의 key는 소문자와 밑줄. 응답의 값 목록에는 `.catch`를 둔다                               | `LATEST`, `orange_tabby`                                                 |
| schema           | `{동사}{X}Schema`와 `{동사}{X}Input`, `get{X}QuerySchema`, `{x}ResponseSchema`, `{x}ListResponseSchema`                           | `getTodoSummaryQuerySchema`                                              |
| 계약·어휘 파일   | 계약은 `{자원}.{request,response,common,error-details}.ts`, 어휘는 `{명사}.constants.ts`에 복수 튜플. 순수 함수 파일은 함수 이름  | `todo-batch.error-details.ts`, `TODO_VISIBILITIES`                       |
| operationId      | `{동사}{자원}`, 목록은 복수                                                                                                       | `getBlockedUsers`                                                        |

경로·칸을 더하거나 바꾸는 절차는 [HTTP 계약](../../apps/api/docs/architecture/http-contracts.md)과 [호환](compatibility.md)이다.

## 서버

| 무엇            | 규칙                                                                                                                                                                   | 예                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| UseCase         | `{동사}{명사}UseCase`. 하나는 `get`, 여럿은 `list`. `handle`·`process`·`on…`을 쓰지 않는다                                                                             | `ListWeeklyAchievementsUseCase` |
| 포트와 메서드   | 읽기는 `{명사}.reader.port.ts`, 저장은 `{명사}.repository.port.ts`. 메서드는 [Repository 메서드](../../apps/api/docs/architecture/conventions.md#repository-메서드) 표 | `todo-comment.reader.port.ts`   |
| 큐              | `<context>.<목적>.v1`                                                                                                                                                  | `planning.todo-import-undo.v1`  |
| 내보내는 이벤트 | `<context>.<aggregate>.<과거형>`                                                                                                                                       | `planning.todo.completed`       |
| 로그 파일       | `<slice>.log-events.ts`                                                                                                                                                | `memos.log-events.ts`           |

## 앱 주소와 데이터

| 무엇        | 규칙                                                                                                                                                                                                                                | 예                                                 |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 주소        | kebab-case 복수 명사, id 자리는 `[{entity}Id]`. 새 주소에 동사를 쓰지 않는다                                                                                                                                                        | `/reports/[reportId]`                              |
| 주소의 값   | 보기는 `view`, id는 `{entity}Id`, 온 곳은 `source`, 한 번 하는 일은 `action`, 참거짓은 `z.stringbool()`. 새 `tab`·`type`·`mode`·`entry`·`from`과 `'1'`을 만들지 않는다                                                              | `friendId`, `isEditing`                            |
| 조회와 쓰기 | `useGet{X}QueryOptions`, `use{동사}{Entity}MutationOptions`, `{FEATURE}_QUERY_KEYS`, `invalidate{X}`, `set{X}InCache`, `refresh{Feature}`([data](../../apps/mobile/docs/architecture/data.md))                                      | `useGetMeQueryOptions`, `invalidateTodoCategories` |
| 저장 key    | `aido_{feature}_{name}_v{n}[:{accountId}]`, 정의 객체는 `{x}StoredValue`([저장 값](../../apps/mobile/docs/architecture/data.md#저장-값)). `dismissed`는 사람이 닫음, `seen`은 보임, `celebrated`는 움직임을 봄, `deferred`는 나중에 | `aido_invite_paw_print_celebrated_v1`              |
| 분석 이벤트 | `{entity}_{object?}_{과거 동사}`, snake_case. 값은 `*_count`·`*_id`·`is_*`. 동사 목록은 [관측](../../apps/mobile/docs/observability.md#선언과-이름)(`aido/analytics-event-catalog`)                                                 | `todo_batch_created { todo_count }`                |
| 언어 key    | 자리는 `title`, `description`, `emptyTitle`, `emptyDescription`, `toasts`, `loadFailed`                                                                                                                                             | `toasts`(`toast` 아님)                             |
| 그림        | `assets/images/{주제}/{주제}-{변형}.webp`, kebab-case                                                                                                                                                                               |                                                    |

## 앱 화면

| 무엇           | 규칙                                                                                                                                                                                                                           | 예                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| 컴포넌트       | `{Entity}{역할}`, 조각은 `.Loading`·`.Error`·`.Empty`·`.Item`. 자리 이름(`Top`, `Left`)은 쓰지 않는다(`aido/component-name`, `aido/namespace-part-name`)                                                                       | `WeeklyAchievementList`              |
| 끝말           | 원래 부품의 이름으로 끝난다: `BottomSheet`, `Chip`, `Tabs`. 줄은 `Row`, 누르는 것은 `Button`, 값 칸은 `Input`, 직접 만든 달력·바퀴는 `Picker`, 주소의 화면은 `{주제}{부분}Screen`                                              | `TodoSearchScreen`, `TodoDatePicker` |
| 그림에서 온 말 | yarn, bubble 같은 말은 그 파일 안의 그리기 조각에만 쓴다. 용어집에 있는 이름은 된다                                                                                                                                            |                                      |
| props와 콜백   | `value`/`onChange`. heroui를 넓힌 것은 그 이름(`isSelected`/`onSelectedChange`, `isOpen`/`onOpenChange`, `value`/`onValueChange`)을 지킨다. 이벤트는 `on{명사}{사건}`, 끝은 `onNext`·`onDone`·`onCancel`·`onClose`·`onDismiss` | `onApplyPress`                       |
| 화면 안의 상태 | `is/has/can/should…`, `selected{명사}`, 저장 전 값은 `draft{명사}`. `picked`·`chosen`·홀로 쓴 `selected`를 쓰지 않는다                                                                                                         | `selectedTodoId`                     |

알리는 부품은 하는 일로 끝말을 고른다.

| 끝말        | 뜻                           |
| ----------- | ---------------------------- |
| `Notice`    | 화면 안의 안내. 닫을 수 있다 |
| `Banner`    | 가장자리의 전체 폭 띠        |
| `Prompt`    | 결정 하나를 묻는다           |
| `Hint`      | 누를 것이 없는 회색 도움말   |
| `Alert`     | 무엇이 실패했다는 뜻         |
| `Coachmark` | 조작할 곳을 한 번 가리킨다   |

## 코드

| 무엇               | 규칙                                                                                                                                                                                     | 예                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| 훅                 | `use{X}`. 상태·주소는 튜플, 읽기만 하면 값, 동작 하나는 함수, 여럿은 `{X}Actions` 객체. 멈추면 `useSuspense{X}`, 불리언은 `useIs{X}`([훅](../../apps/mobile/docs/architecture/hooks.md)) | `useFeedFriendId`, `useIsOnline` |
| Policy와 모델 함수 | `{Entity}Policy`. 동사는 `can/should/is/has/get/calculate/find/with/filterBy/orderBy`, 첫 인자는 모델이다([모델](../../apps/mobile/docs/architecture/model.md#모델과-policy))            | `TodoListPolicy`                 |
| 함수               | 동사로 시작하고 결과를 말한다. `xOf`·`getXFromY`·`tryX`를 쓰지 않는다(앱 `aido/function-name`)                                                                                           |                                  |
| 표시와 좌표        | `{x}.view-model.ts`(`get{X}`, `get{X}LabelKey`, `format{X}`), `{x}.geometry.ts`, `{x}-draft.ts`, `{x}-analytics.ts`(ls-lint)                                                             | `todo-time.view-model.ts`        |
| 파일과 폴더        | kebab-case, 내보내는 이름이 파일 이름, 역할 접미사. 새 `index.ts`와 `helpers`·`common`을 만들지 않는다(ls-lint, `aido/no-barrel-file`)                                                   | `use-push-permission-action.ts`  |

## 상수와 숫자

- 모듈의 고정 기준과 값 목록에는 `UPPER_SNAKE_CASE`를 쓴다. 실행할 때 정해지는 값·스키마·옵션은 `camelCase`다. 한 함수만 쓰는 값은 그 안에 둔다.
- 숫자에 업무상 의미가 있으면 역할과 단위를 함께 쓴다(`RETRY_DELAY_MS`, `durationSeconds`, `completionRatio`). 변환 계수·한도는 소유한 모델이나 기능에서 한 번만 정한다.
- 앱 소스·서버·계약의 10진수 정수는 다섯 자리부터 세 자리씩 끊는다(`1000`, `10_000`, `1_000_000`). 연도·아이디 문자열과 16진수 색에 구분자를 덧붙이지 않는다(`unicorn/numeric-separators-style`).

## 헷갈리는 짝

| 이 말      | 뜻                                               | 저 말          | 뜻                      |
| ---------- | ------------------------------------------------ | -------------- | ----------------------- |
| repeat     | 사람이 고르는 반복 설정                          | series         | 저장된 반복 묶음        |
| accountId  | 로그인한 사람의 범위                             | userId         | 아무 사람               |
| report     | AI 리포트                                        | moderation     | 나쁜 내용을 신고하는 일 |
| carry over | 지난 할 일을 오늘로 옮기는 일(leftover가 아니다) | invited friend | 내 초대로 들어온 친구   |

계정에 대한 동사는 넷이다: sign up, log in, log out, delete account.

## 바꾸지 않는 이름

| 이름                                                                                                                                                                                       | 까닭                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| 이미 나간 요청의 `limit`, 응답의 `hasMore`, 경로의 동사, operationId                                                                                                                       | 출시 앱이 읽는 계약이다([호환](compatibility.md)) |
| Context가 없는 큐 이름(`todo-reminder.v1`)                                                                                                                                                 | 바꾸면 기다리던 작업이 사라진다                   |
| 주소의 값 `startVoice='1'`, `startVoiceNote='1'`, `entry`, `type`, `category`, `devNight`와 주소 `/friends/search`, `/friends/add`                                                         | 이미 나간 주소다                                  |
| 버전 없는 저장 key `aido_calendar_view_mode`, `aido_font_scale`, `aido_language`, `aido_theme_mode`, 안전한 저장소의 `aido_installation_id`, `aido_device_id`, `aido_draft_encryption_key` | 바꾸면 고른 설정과 기기 식별, 초안을 잃는다       |
| 분석 이벤트 `badge_*`, `voice_capture_*`, `todo_*`                                                                                                                                         | 쌓은 기록과 이어진다                              |
| `profile-icons/*`, iOS 위젯 `AidoTodayList`                                                                                                                                                | 이미 나간 key와 홈 화면에 놓인 위젯이다           |
| 앱의 `*-log-events.ts`                                                                                                                                                                     | `.ls-lint.yml`이 정한 꼴이다                      |
| `Result`, `TodoRow.Checkbox`, 옛 단수 이름 `REWARD_TYPE`·`PREMIUM_CAP_STATE`                                                                                                               | 바꿔도 얻는 것이 없다                             |

이 규칙에 맞지 않는 내부 이름은 그 파일을 고칠 때 함께 바꾼다.
