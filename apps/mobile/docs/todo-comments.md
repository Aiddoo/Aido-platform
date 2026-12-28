# Todo 댓글 구현 규칙

> 할 일 상세 한 화면에서 댓글과 답글(2단계)을 읽고 쓰는 규칙이다. 공통 레이어와 UI 규칙은
> [architecture](./architecture/structure.md), [ui](./architecture/ui.md), [testing](./testing.md)를 우선한다.

## 목표와 경계

인스타그램처럼 할 일 본문 아래에서 댓글을 훑고, 답글은 그 자리에서 펼치고, 답글 달기·수정은 화면 이동 없이
키보드 위 작성 바에서 끝낸다.

- 단계는 **댓글 → 답글** 두 개뿐이다(답글 깊이 1단). 답글에 답하면 서버가 같은 묶음 끝에 붙이고 누구에게 답했는지는 `replyTo`(본문 앞 `@이름`)로만 준다. 트리가 오지 않으니 재귀로 그리지 않는다.
  들여쓰기는 최대 1단계라 답글 본문 폭이 모두 같다.
- 화면은 `/todo/[todoId]` 하나다. 알림·링크로 여는 댓글 위치는 `?comment=<id>`다. 신고 시트는 `comments/[commentId]/report`다.
- 모바일은 묶음·답글 수·대표 답글·참여자·권한·`@멘션` 이름을 다시 계산하지 않는다. 서버 read model(v2)을 그린다.
  클라이언트가 정하는 것은 렌더 순서에 따른 연결선의 마지막 행뿐이다.
- 할 일 본문은 `TodoDetailSummary`가 소유한다. 각 feature 컴포넌트는 바깥 여백이나 화면 순서를 모른다.

## 상태와 소유자

| 구분          | 무엇                                                 | 어디서                                                                                                                |
| ------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 서버 상태     | 묶음 페이지, 묶음별 답글 페이지, 할 일 상세          | TanStack Query 무한 쿼리 2종 + 상세 쿼리                                                                              |
| URL 상태      | 정렬 `sort`, 알림·링크로 연 위치 `comment`           | `todoCommentParamsSchema` 읽기 훅 `useTodoCommentParams`와 세터 `useTodoCommentSort`(`comment`를 함께 지운다)         |
| 작성기        | 모드(`new`·`reply`·`edit`)와 대상, 이어 쓰기 입력값  | `TodoCommentPane`의 세션이 가진 `useForm` 하나. 하위는 `useWatch`·`useFormState`                                      |
| 펼친 묶음     | 묶음별 펼침 여부                                     | `TodoCommentExpansionProvider`의 저장소. 묶음은 `useThreadExpansion(id)`로 자기 값만 구독한다                         |
| 강조          | 알림·링크로 연 댓글 하나(1.6초)                      | `TodoCommentRevealProvider`의 저장소. 그 글의 줄(`AnchoredCommentRow`)만 `useIsTodoCommentHighlighted(id)`로 구독한다 |
| 날아가는 하트 | 화면에 하나                                          | `TodoCommentHeartFlightProvider`. 새로 두 번 누르면 앞 하트를 지운다                                                  |
| 클라 계산     | 상대 시간, 좋아요 ±1, 더블탭 애니메이션, 키보드 위치 | `useMinuteNow`, `TodoCommentPolicy`, Reanimated shared value                                                          |

전체 화면과 펼친 피드 칸은 같은 조각을 각자 route에 나열한다. 화면 URL은 `/todo/42?sort=LATEST&comment=cm_1`,
pane은 `/feed?todoId=42&comment=cm_1`이다. 바꿀 때는 search만 바꾸고, 원시 `setParams` 대신 이름 있는 세터를 쓴다([params 튜플](./architecture/state-and-routing.md#params-튜플)).

## 서버 계약 (`@aido/api`)

- 읽기(v2)
  - `GET /v2/todos/:todoId/comments?sort&cursor&size(30)&anchorCommentId` → `{ items: TodoCommentThread[], pagination, anchor }`
  - `GET /v2/todos/:todoId/comments/:commentId/replies?cursor&size(10)&aroundReplyId` → `{ items, pagination }`
  - cursor는 방향을 담고 있다. `nextCursor`·`previousCursor`를 그대로 보낸다. 첫 페이지만 `anchorCommentId`·`aroundReplyId`를 쓴다.
- 쓰기(v1): `POST comments`(`parentId` = 답할 글, 서버가 묶음 머리로 다시 정함),
  `PATCH`/`DELETE comments/:id`, `PUT`/`DELETE .../likes`. 응답은 v1 모양이라 mapper가 `parentId`를 `threadCommentId`로 읽는다.
- `viewer.isLiked`만 좋아요 여부다. `author.userTag`는 `string | null`이다.

## 모델과 Policy

댓글은 `domains/todo-comment.model.ts`(`TodoCommentPolicy`), 묶음과 페이지는 `domains/todo-comment-thread.model.ts`(`TodoCommentThreadPolicy`)가 모델과 규칙을 소유하고, `apis/todo-comment.mapper.ts`가 계약 DTO를 모델로, 폼 값을 요청으로 바꾼다.

- zod: 모델 스키마는 `domains/`에서 앱 모양으로 직접 정의하고 시각은 `Instant`다. `schemas/`는 폼·params·초안·요청 모양만 둔다.
  계약(`@aido/api/contracts/todo-comment/v<n>`)은 `apis/`와 `schemas/`만 import한다(dependency-cruiser가 검사).
- `TodoCommentPolicy` 메서드(댓글 하나)
  - 상태: `getStatus(active | deleted | blockedAuthor)`, `isActive`, `isReply`
  - 권한: `canLikeComment`, `canReplyToComment`, `canEditComment`, `canDeleteComment`, `canDeleteOnlyAsTodoOwner`,
    `canCopyComment`·`findCopyableContent`, `canReportComment`, `canBlockCommentAuthor`, `isTombstonedOnDelete`
  - 캐시 변환: `withLiked`, `withLikeResult`, `withContentEdited`, `withTombstoned`
- `TodoCommentThreadPolicy` 메서드(묶음 하나)
  - 답글 수: `getRemainingReplyCount`(아직 불러오지 않은 수), `hasReplies`
  - 찾기: `findCommentInThread`, `findAnchoredReplyId`(알림으로 연 위치가 이 묶음의 답글인지)
  - 캐시 변환: `withReplyAdded`, `withCommentRemoved`
- 페이지를 한 목록으로 펴는 일(`flattenThreadPages`·`flattenReplyPages`)은 `queries/todo-comment-pages-cache.ts`가 하고 쿼리 `select`가 부른다.
- 화면 상태인 답글 아래 줄(`getReplyFooter`), 펼침(`expandThread`), 접힌 묶음의 숨은 답글 수(`getCollapsedHiddenReplyCount`)는 `utils/todo-comment-replies.view-model.ts`에 둔다.
- 화면 분기는 `getStatus`·`getReplyFooter`를 ts-pattern으로만 나눈다. 개수와 숨김을 화면에서 다시 세지 않는다.

`domains/todo-comment-composer.model.ts`는 작성기가 하는 일(새 댓글·답글·수정과 그 대상)인 `TodoCommentComposer`와 작성 규칙
(`TodoCommentComposerPolicy`)만 맡는다. 대상 찾기, 이어 쓰기, 바뀐 글 판정(`isUnchanged`, 같으면 PATCH하지 않는다)이
있다. 보낼 글은 앞뒤 공백을 지운 값(`getTrimmedContent`)이고 빈 칸 판정(`isBlankContent`)이 그것으로 정해진다. 폼 값을 요청으로
바꾸는 일과 멱등 키 재사용(`toTrimmedContents`·`toTodoCommentChainSubmission`)은 mapper, 폼 스키마·폼 값은
`schemas/todo-comment-form.schema.ts`(작성기 상태는 모델 스키마로 검사한다), 칸을 지운 뒤 포커스가 갈 칸은
`utils/todo-comment-form.view-model.ts`, 초안 키와 원본 시각은 `utils/todo-comment-draft.ts`에 있다.

## 화면 조립

```tsx
// components/todo-comment-pane.tsx. 상세 화면은 네이티브 헤더, 펼친 피드 칸은 직접 그린 제목 줄을 titleBar로 넘긴다.
// 세션·볼 수 없음 가드·키보드 제스처·작성 바는 이 칸만 써서 같은 파일의 지역 컴포넌트다
<TodoCommentSession>
  {titleBar}

  <TodoAvailabilityGuard fallback={<TodoDetailSummary.Unavailable />}>
    <TodoCommentKeyboardGesture>
      <QueryErrorBoundary resetKeys={[todoId]}>
        <Suspense fallback={<TodoCommentPane.Loading />}>
          <QueryErrorBoundary
            resetKeys={[todoId, sort, comment]}
            resetScope="parent"
            fallback={TodoCommentPane.CommentsError}
          >
            <TodoCommentThreadList
              header={
                <>
                  {/* 할 일(TodoDetailSummary) → 구분선 → 댓글 수·정렬(TodoCommentPane.Toolbar) */}
                </>
              }
            />
          </QueryErrorBoundary>

          <TodoCommentComposerBar />
        </Suspense>
      </QueryErrorBoundary>

      <TodoCommentHeartFlight />
    </TodoCommentKeyboardGesture>
  </TodoAvailabilityGuard>
</TodoCommentSession>
```

- 본문·댓글·작성 바는 같은 상세 조회를 읽어 기다림 경계(`Suspense`)가 하나다. 경계 여럿이 함께 기다리다 한쪽만 다시 그려지면 React 19.3이 서로의 재시도를 번갈아 그려 응답 전까지 렌더가 끝나지 않는다(개발 번들에서 토큰 만료 뒤 상세를 열 때 재현). fallback(`TodoCommentPane.Loading`)에는 경계도 Suspense 조회도 두지 않고, 댓글 목록 오류만 안쪽 `QueryErrorBoundary`가 받아 작성 바는 남긴다. 목록 머리가 본문(상세)을 그려 안쪽 경계는 다시 시도 범위를 칸과 함께 쓰고(`resetScope="parent"`), 상세 오류는 안쪽 fallback의 머리가 다시 던져 칸 경계 한 곳이 받는다. 범위가 갈리면 칸 전체 오류의 다시 시도가 상세를 다시 받지 않는다.
- 화면은 `todoId`를 props로 넘기지 않는다. 블록 컴포넌트가 `const [todoId] = useTodoId()`로 읽고, 가상 목록의 댓글·답글 행은 route 훅을 부르지 않고 댓글 모델의 `todoId`를 읽는다(Oxlint `aido/no-route-id-props`가 검사).
- 스크롤은 `TodoCommentThreadList`의 `FlashList` 하나다. `renderScrollComponent`로 `TodoCommentScrollView`(`KeyboardChatScrollView`)를 쓰고 받기 전·실패 화면도 같은 스크롤이다.
  할 일 본문·댓글 수와 정렬은 칸이 `header`로 넘기고, 목록이 그 아래에 더블탭 안내·이전 댓글 보기를 붙인다. 묶음 행만 가상화하고 답글은 그 행 안에 그린다.
- 정렬을 바꾸면 새 정렬의 첫 페이지를 미리 받은 뒤 URL을 바꿔 목록이 fallback으로 빠지지 않는다. 미리 받지 못하면(서버 장애) 정렬은 바꾸고 목록 자리에 실패와 다시 시도를 보인다. 오프라인이면 미리 받기가 멈춰 연결될 때까지 정렬 버튼이 기다리고 보던 목록은 그대로다. 목록 `key`에는 정렬을 넣지 않는다(다시 마운트하면 FlashList가 다시 재는 동안 행이 빈다). FlashList가 보던 첫 행 자리를 지키려 옮긴 스크롤은 같은 커밋에서 맨 위로 되돌린다.
- 할 일을 볼 수 없으면(`TodoAvailabilityGuard`, `TODO_0801`) 본문·댓글 대신 `TodoDetailSummary.Unavailable` 하나만 보인다.
- `TodoDetailSummary`는 친구 이름(친구 할 일만) → 도장과 제목 → 알약 줄(`TodoFacts`: 카테고리·날짜·시간·반복·우선순위·나만 보기) → 실에 매달린 하위 할 일 → 조회수와 콕 → 감사 줄 순서다. 카드로 감싸지 않는다. 조각마다 `queries/todo-details.queries.ts`의 `select`로 자기 몫만 읽어, 체크하거나 댓글 수가 바뀌어도 다른 조각은 다시 그려지지 않는다.
- 알약은 내 할 일이면 눌러서 그 값을 바꾸는 시트를 열고(반복·우선순위는 수정 시트), 친구 할 일이면 보기만 한다.
- 체크는 내 할 일(`permissions.canEdit`)만 기존 토글 mutation으로 눌리고 친구 할 일은 읽기 전용이다. 상세는 피드 날짜를 몰라 `todo-cache`의 `getOptimisticListDate`로 고칠 목록을 고른다.
- 상세 응답에는 반복 규칙이 없다. 내 반복 할 일은 시작일 목록에서 규칙을 읽어 요약하고, 친구 할 일과 받기 전에는 "반복"만 보인다.

## 묶음과 답글

- 묶음 행(목록 파일의 지역 `Thread`) = 댓글 행 + 답글(`Replies`). 댓글과 답글은 같은 `TodoCommentRow`로 그리고, 답글 더 보기·숨기기·다시 시도는 실 끝에 매달린 `MoreRepliesRow`다.
- 접힘: 서버의 대표 답글 1개와 "답글 N개 더 보기"(대표 답글이 없으면 "답글 N개 보기").
- 펼침: 답글 첫 페이지(10개)를 그 자리에 붙이고, 아래 줄은 `getReplyFooter`가 정한다.
  - 다음 페이지에 남은 답글이 있으면 "답글 N개 더 보기"(`viewMore`)
  - 사용자가 펼쳤고(`source: 'user'`) 2개 이상 불러왔으면 "답글 숨기기"(`hide`)
  - 답글을 올려 앱이 펼쳤거나(`source: 'auto'`) 답글이 하나뿐이면 줄 없음(`none`). 이때 마지막 답글의 `hasMore`가 false라 실이 그 줄에서 끝난다.
- 펼침 상태는 화면의 `TodoCommentExpansionProvider`가 저장소(`Map<threadCommentId, ThreadExpansion>`)로 들고 묶음마다 자기 값만 구독해, 한 묶음을 펼쳐도 다른 묶음과 작성기는 다시 그려지지 않는다. 사용자가 누르면
  `source: 'user'`, 작성 바가 답글을 올리면 `expandThread(current, 'auto')`로 저장해 사용자가 직접 연
  묶음은 그대로 둔다. 알림으로 연 답글 묶음은 사용자가 고른 것이라 `user`로 시작한다.
  로딩 중에는 같은 높이의 답글 skeleton 1행을 둔다. 위 행은 움직이지 않는다.
- 개수는 `formatCompactCount`로 줄여 쓴다("답글 1.2천개 보기"). 좋아요는 `IconCountButton countDisplay="compact"`라
  숫자가 바뀌어도 옆 "답글 달기"가 움직이지 않는다.

### 답글을 잇는 실

- 줄마다 자기 조각만 그린다. 댓글은 공용 `ThreadLineTrunk`, 답글과 더 보기 줄은 `ThreadLineBranch`다. 깊이는 `TodoCommentPolicy.isReply(comment)`로 정하고 부모는 아래로 이어지는지(`hasMore`)만 넘긴다.
- 자리는 `utils/todo-comment-row.geometry.ts` 한 곳이다. 글자 크기와 무관한 얼굴 크기(댓글 36, 답글 28)와 고정 여백에만 맞추고 재지 않는다. 실은 얼굴 안으로 1pt 들어가 끊긴 끝도 겹친 선도 보이지 않는다.
- 내려가는 실은 줄의 위아래에 붙어 있어 여러 줄 본문, 큰 글자, 묘비 줄에서 높이가 바뀌면 함께 길어진다. 줄 사이에 `gap`을 두면 실이 끊기므로 여백은 줄 안에 둔다.

### 줄 (`TodoCommentRow`)

- 이름 줄은 이름, `#태그`, 작성자 배지, 시간 순서이고 자리가 모자라면 다음 줄로 넘긴다. 폭을 재서 나누지 않아 첫 화면 뒤에 밀리지 않는다. `⋯`는 첫 줄 끝에 둔다. 시간은 `useMinuteNow` 기준이라 렌더 중 `new Date()`를 쓰지 않는다.
- 본문: `@멘션`을 중첩 Text로 한 문단에 그린다. `replyTo.authorName`이 null이면(탈퇴·차단) 멘션 없이 본문만.
- 묘비(`deleted`)·차단(`blockedAuthor`): 흐린 아바타 + 안내 문구. 좋아요·답글·`⋯` 없음.
- `⋯`와 길게 누르기: 같은 시트(`TodoCommentActionsBottomSheet`, `useOpenSheet`)를 연다. 내 글은 수정·복사 / 삭제, 남의 글은 복사·신고 / 차단,
  내 할 일의 남의 글은 삭제도 보인다. 고른 일은 시트가 닫히기 시작한 뒤에 한다. 삭제는 항상 확인하고, 답글이 남는 댓글이면 묘비로 남는다고 안내한다.
  할 수 있는 일은 `useTodoCommentActions` 한 곳이 정하고, 본문의 `accessibilityActions`도 같은 이름을 써 스크린리더가 같은 일을 한다([Link](./architecture/state-and-routing.md#link)).

### 더블탭 하트

- RNGH v3 `useTapGesture({ numberOfTaps: 2 })`와 `useLongPressGesture`를 `useExclusiveGestures`로 묶는다(`useCommentGesture`).
  한 번 탭은 아무 동작도 하지 않는다.
- 하트는 누른 자리에서 실로 그려져 하트 단추로 날아간다. 그림은 `TodoCommentHeartFlight` 한 장(Skia)이고 날지 않는 동안에는 캔버스가 없다. 시계 하나가 모든 움직임을 정하고(`utils/todo-comment-heart-flight.geometry.ts`) JS에는 끝났다는 신호만 온다.
- 단추가 쓰는 칸 뒤에 있으면 그 자리에서 사라진다. 댓글이 지워지거나, 화면을 떠나거나, 앱이 뒤로 가면 바로 내린다.
- 메모리가 적은 기기는 날리지 않고 단추만 튄다. 동작 줄이기는 단추 색만 바뀐다(`useEffectLevel`).
- 이미 좋아요면 애니메이션만 나오고 요청은 보내지 않는다.
- 안내 줄: 첫 묶음 위 "댓글을 두 번 탭하면 하트를 남길 수 있어요". 처음 더블탭하거나 닫으면 계정당 다시 보이지 않는다
  (`useMyPendingCoachmark('comment-double-tap')`, 기록은 `coachmarkCompletedAtStoredValue`).

## 작성 바와 키보드

- 작성 바(`TodoCommentPane`의 지역 `TodoCommentComposerBar`)는 목록 아래 한 번 놓인다. `KeyboardStickyView`로 키보드를 따라가고, 아래 여백은
  `useKeyboardHandler` worklet의 진행률로 바뀌어 JS 리렌더 없이 60fps로 붙는다(`KeyboardAdaptiveButton`과 같은 방식).
- 키보드가 열린 채 작성기가 커지면 그 차이만큼 `extraContentPadding`으로 목록 끝을 올린다.
- 답글·수정이면 칸 위쪽에 누구에게 답하는지 한 줄과 닫기가 보인다. 보낼 글이 없으면 보내기가 옅다. 한 칸은 네 줄까지 커지고 그 뒤로는 안에서 스크롤한다.
- 답글 달 댓글이 그사이 지워졌으면 쓴 글을 새 댓글로 남기고 알린다.
- 답글 달기·수정: 폼을 `toReplyFormValues`·`toEditFormValues`로 reset하고 입력창에 focus한다. 키보드가 다 올라오면
  `TodoCommentRevealProvider`가 대상 행과 작성 바의 화면 위치를 재서 겹친 만큼만 목록을 올린다.
- 새 댓글과 수정은 `networkMode: 'always'`다. 오프라인이면 멈추지 않고 실패해 입력값을 남기고 연결 뒤 몰래 보내지 않는다.
- 게시: 답글이면 그 묶음 답글 끝과 묶음 수에 붙이고 묶음을 펼친다. 새 댓글은 정렬 자리를 서버가 정하므로 묶음 목록만 다시 받는다.
  낙관적 행은 넣지 않는다. 같은 글을 다시 보내면 처음 멱등 키를 다시 쓴다.
- 초안: 모드별 MMKV 초안(`todo-comment-draft.ts`). 수정 초안은 서버 수정 시각보다 오래되면 버린다.
- 뒤로가기: 보내는 중이면 막고, 작성기(`reply`·`edit`)가 열려 있으면 키보드와 작성기를 함께 닫고, 아니면 native pop.
  Header back과 Android 뒤로 가기(`useAndroidBackHandler`, 화면 포커스 동안만)가 같은 `useTodoCommentBack`을 쓴다. 둘 다 제목 줄이 듣는다.
  iOS swipe는 결과가 native pop일 때만 켠다. pane은 더 닫을 게 없으면 선택을 푼다.

## Query, mutation, cache

- 키(`queries/todo-comment-query-keys.ts`): `all → todo(todoId) → threadLists → threads(sort, anchorCommentId)`, `… → replyLists → threadReplies(commentId) → replies(aroundReplyId)`.
- 무효화·갱신은 `queries/todo-comment-cache.ts`만 거친다. 페이지 변환과 페이지 cursor는 `queries/todo-comment-pages-cache.ts` 순수 함수다.
- 좋아요: 행마다 요청 관찰자는 하나이고(본문 두 번 탭과 하트 버튼이 함께 쓴다) `scope: todo-comment-like:<id>`로 같은 댓글 연타를 직렬화, `cancelQueries(todo)` → 묶음·답글 캐시 ±1.
  응답은 댓글마다 센 `likeComment` 키의 마지막만 서버 값으로 쓰고, 실패하면 마지막 하트만 되돌린 뒤 목록을 다시 받는다.
  앞 응답을 쓰면 뒤에 누른 하트가 깜빡인다.
- 삭제: 낙관적으로 빼고(답글이 남은 댓글은 묘비, 마지막 답글을 잃은 묘비 묶음은 제거) 실패하면 그 댓글만 지운 자리에 되돌린다(`restoreTodoCommentToCaches`). 마지막 지우기가 끝나면 할 일 댓글 수만 다시 받는다.
- 수정: 낙관적 본문 교체 후 혼자 끝난 수정만 글 칸(`content`·`isEdited`·`editedAt`)을 서버 값으로 확정, 실패하면 글 칸만 되돌린다. 겹친 수정은 응답 순서가 서버 처리 순서와 다를 수 있어 응답을 쓰지 않고 마지막 수정이 끝날 때 다시 받는다(`settleTodoCommentEdit`).
- 캐시를 통째로 스냅샷해 되돌리지 않는다. 함께 누른 다른 하트·지운 댓글이 사라진다([낙관적 갱신](./architecture/data.md)).
- 오류: 각 mutation의 `onError`는 롤백을 한다(`TODO_0833`·`TODO_0831` "이미 삭제된 댓글"이면 그 행을 캐시에서 빼 서버 상태에 맞춘다). 이미 삭제된 댓글과 연타(429)는 기능이 경고 토스트를 띄우고 `isHandledByFeature`로 전역에서 뺀다. 나머지 안내는 `meta.errorFeedback` 전역 피드백이 햅틱·토스트·Sentry를 한 번 처리한다([오류 처리](./error-handling.md#mutation-오류-피드백)). 삭제 확인 시트는 실패하면 남고, 이미 삭제된 댓글이면 닫힌다.
- 알림으로 연 위치: `comment`가 있으면 anchor 페이지를 받아 그 묶음으로 옮기고(답글이면 펼쳐서) 1.6초 강조한다. 강조는 그 글의 줄만 구독해 켜지고 꺼져도 목록의 `renderItem`과 다른 행은 그대로다. 강조하는 동안 다른 위치를 받으면 그 위치로 다시 1.6초를 세고, 사라진 위치면 바로 끈다.
  `anchor: null`이면 "찾는 댓글이 삭제됐거나…" 토스트 후 목록 맨 위.

## 분석

[`constants/todo-comment.events.ts`](../src/features/engagement/comment/constants/todo-comment.events.ts)의 `AppEventMap`만 쓴다. GA 측정기준·측정항목은 [GA 콘솔 설정](./analytics-ga-console.md#c-1-댓글-측정기준측정항목)에 있다.

## 검증

- 단위: model/Policy(댓글·묶음·작성기), 비자명한 mapper, `queries/*-cache`(페이지 고치기·펴기·cursor), draft(위치는 Oxlint `aido/todo-comment-test-location`이 검사).
- 다시 그리는 범위: `hooks/use-todo-comment-expansion.test.tsx`(펼친 묶음만), `hooks/use-todo-comment-reveal.test.tsx`(강조한 댓글만). 화면 흐름은 `__tests__/todo-detail-screen.test.tsx`, 묶음 흐름(알림 위치·펼치기·스크린리더 동작)은 `__tests__/todo-comment-thread.flow.test.tsx`다.
- native: iOS·Android에서 목록, 펼치기·더 보기·숨기기, 답글 달기(키보드 위 대상 행), 게시 후 위치, 수정·삭제·신고·차단,
  묘비·긴 이름·큰 숫자, 더블탭(동작 줄이기·연타·이미 좋아요), 알림 위치(`?comment=`), pane, 라이트·다크, 글자 크기 xsmall~xlarge, ko·en.
