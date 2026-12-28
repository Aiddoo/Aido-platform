# 함수 형태

함수·메서드·콜백을 어떤 모양으로 쓸지 정할 때 읽는다. 서버·앱 공통이고, 검사 칸에 규칙 이름이 없으면 리뷰로 본다.

| 자리                              | 모양                                                  | 검사                              |
| --------------------------------- | ----------------------------------------------------- | --------------------------------- |
| 모듈 맨 바깥                      | `function` 선언                                       | `aido/function-declaration`       |
| 앱 컴포넌트 조각                  | `function CardItem() {}` 뒤에 `Card.Item = CardItem;` | `aido/namespace-function-name`    |
| `memo` 같은 함수로 감쌀 때        | `memo(function Item() {})`                            | `aido/function-declaration`       |
| 함수 안의 함수(핸들러 등)         | `const` 화살표                                        | `aido/function-declaration`       |
| 콜백 인자                         | 화살표                                                | `eslint/prefer-arrow-callback`    |
| 값만 돌려주는 화살표              | 중괄호 없이 식으로                                    | `eslint/arrow-body-style`         |
| 앱 class의 멤버                   | 화살표 필드 `load = async () => {}`                   | `aido/no-class-method`            |
| 서버 class의 멤버                 | 메서드, 비공개는 `#name`                              | `aido/no-class-arrow-field`       |
| 생성자·getter, React·Error 재정의 | 메서드                                                | `aido/no-class-method`가 뺀다     |
| 일반 객체의 멤버                  | 화살표 속성 `{ of: (id) => … }`                       | `aido/no-object-method-shorthand` |
| 앱의 `XPolicy` 객체               | 메서드 축약과 `this`                                  | `aido/policy-facade`              |
| generator, overload, 타입 가드    | 함수 안에서도 `function` 선언                         | 리뷰                              |
| 테스트                            | 화살표 콜백, 도우미는 `function` 선언                 | 리뷰                              |

## 라이브러리 기능을 쓰는 순서

1. 실행 환경에서 지원하는 표준 API를 찾는다. 서버는 [Node 버전](../../.nvmrc), 앱은 Hermes에서 동작하는지 확인한다.
2. 프레임워크와 SDK의 공개 API를 확인한다. [catalog](../../pnpm-workspace.yaml)와 lockfile에서 설치 버전을 확인하고 해당 버전의 공식 문서와 타입에서 옵션을 찾는다.
3. 기존 의존성을 살핀다. 배열을 나눌 때는 es-toolkit의 `chunk`, 외부 입력을 검증할 때는 Zod를 쓴다. 같은 인자를 그대로 넘기는 함수는 만들지 않는다.
4. 새 의존성이 필요하면 유지보수 상태와 실행 환경, 번들 영향을 확인한다. 공급자나 저장 방식을 바꿀 수 있어야 하는 호출은 포트 뒤의 어댑터에 둔다. 발송 동의, 할 일의 반복 종료일 같은 업무 규칙은 도메인에 둔다.

교체 전에는 [출시 계약](compatibility.md)과 실제 호출부에서 성공, 오류, 경계값을 확인한다. 기본 옵션이 다르면 기존 동작을 명시한다. 호출부와 테스트를 함께 옮기고 대체한 내부 구현을 지운다. 기존 동작을 보존할 수 없는 부분은 차이가 드러나는 테스트로 남긴다.

## `let`을 쓰는 자리

기본은 `const`다. 다시 대입하지 않는 `let`은 `prefer-const`가 막고, 아래는 리뷰로 본다.

- 쓴다: 쪽 넘기기 위치, 글자·해시를 훑는 계산, 구독·타이머처럼 시간이 지나며 바뀌는 상태.
- 쓰지 않는다: 합계 모으기(`sum`·`sumBy`), 갈래나 `try` 안에서 값 채우기. 값을 돌려주는 함수·메서드로 뺀다.

```ts
// 나쁨: 어느 갈래가 값을 채웠는지 끝까지 읽어야 안다
let plan: SortOrderMovePlan;
if (targetId == null) {
  plan = planMoveToEdge(…);
} else {
  plan = planMoveRelativeTo(…);
}

// 좋음: 갈래마다 바로 돌려준다
const plan = await this.#planMove(category, userId, input);
```

## 앱 class와 서버 class가 다른 이유

- 서버: Nest 데코레이터는 prototype 메서드에 붙는다. Entity는 행마다 만들어져 필드로 함수를 두면 그만큼 메모리를 쓴다.
- 앱: 서비스 메서드는 값으로 넘겨질 때가 많아 `this`를 잃는 것이 실제 버그다. 화살표 필드는 `this`를 잃지 않는다.

## 그 밖

- 인자 수, 함수·파일 길이는 [서버 코드 규칙](../../apps/api/docs/architecture/conventions.md#서버에서-지키는-코드-규칙), 훅의 반환 모양은 [훅](../../apps/mobile/docs/architecture/hooks.md)이다.
- 함수 이름은 [이름](naming.md#코드)이다.
