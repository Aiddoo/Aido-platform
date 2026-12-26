# 서버 문서 안내

서버 작업에 필요한 문서를 고를 때 읽는다. 순서대로 읽을 필요는 없다. 새 기능은 [새 기능 추가](new-feature.md)부터 따른다. 꼭 지키는 서버 규칙은 [서버 AGENTS](../AGENTS.md), 공통 코드 규칙은 [루트 AGENTS](../../../AGENTS.md#공통-코드-규칙)에 있다.

## 설계·규칙

| 작업                                          | 문서                                             |
| --------------------------------------------- | ------------------------------------------------ |
| 새 기능(slice·UseCase)을 더하는 순서          | [새 기능 추가](new-feature.md)                   |
| Context·slice·레이어 의존·공개 면·포트        | [아키텍처](architecture/structure.md)            |
| 파일·클래스·메서드·상수 이름, 공유 값 선언    | [이름 사전](architecture/conventions.md)         |
| Entity·VO·팩토리·상태 전이·도메인 서비스·오류 | [도메인 모델](architecture/domain-modeling.md)   |
| Context별 업무 용어·코드 이름·상태 전이 표    | [용어집](glossary.md)                            |
| Drizzle·raw SQL·시간 칼럼·풀·마이그레이션     | [영속성](architecture/persistence.md)            |
| 큐·도메인 이벤트·크론·배포 중 내구성          | [작업과 이벤트](architecture/jobs-and-events.md) |
| Controller·DTO·페이지네이션·Swagger·요청 헤더 | [HTTP 계약](architecture/http-contracts.md)      |
| 무엇을 어느 층에서 테스트하나, 실행·격리      | [테스트](testing.md)                             |
| 로그 키·경보·예외 보고·환경별 전달·지연       | [관측](observability.md)                         |
| 경보 key·조건·첫 대응                         | [경보 카탈로그](alerts.md)                       |
| JWT·서명 키·TLS·웹훅·AI 데이터 처리·보관 기한 | [보안](security.md)                              |
| 배포 환경·공급자 선택·부팅 검증·운영 env      | [설정](configuration.md)                         |
| 캐시·잠금·메모리 상한·인스턴스·DB 확장        | [확장](scaling.md)                               |
| 외부 공급자 호출 정책·체크리스트              | [외부 호출](architecture/outbound.md)            |
| 언어 결정·카탈로그·언어 추가                  | [다국어](i18n.md)                                |

## 기능

| 작업                            | 문서                                                                                               |
| ------------------------------- | -------------------------------------------------------------------------------------------------- |
| 권한·한도·플랜·만료·유료 기능   | [유료 기능과 권한](entitlements.md)                                                                |
| 구독·결제 웹훅                  | [결제](billing.md)                                                                                 |
| 카테고리 삭제·안의 할 일 처리   | [할 일 카테고리](todo-categories.md)                                                               |
| 캘린더 가져오기·작업·되돌리기   | [캘린더 가져오기](todo-imports.md)                                                                 |
| 반복 할 일·휴면                 | [반복 할 일](todo-series.md), [휴면·복귀](todo-series-dormancy.md)                                 |
| 할 일 떠 있는 시각              | [서버 구현](todo-floating-time.md), [공통 규칙](../../../docs/conventions/dates.md#5-떠-있는-시각) |
| 푸시 정책·일정·알림 종류·문구   | [푸시 알림](push-notifications.md)                                                                 |
| 알림을 받을 사람·아침·저녁 갈래 | [알림 대상과 갈래](reminder-audience.md)                                                           |
| 푸시 delivery·receipt·기기·큐   | [푸시 발송](push-delivery.md)                                                                      |
| 마케팅·대량 발송·방해 금지·지표 | [알림 발송 설계](notifications.md)                                                                 |
| 관리자 채널 알림                | [관리자 알림](admin-notifications.md)                                                              |
| AI 프롬프트·업체·비용·평가      | [AI](ai.md)                                                                                        |

## 운영

| 작업                                  | 문서                                                                                                                                                                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 개발 환경·실행 명령                   | [API README](../README.md)                                                                                                                                                                                                        |
| GitHub Actions·Stack 검증             | [CI](ci.md)                                                                                                                                                                                                                       |
| 운영 migration·이미지·배포·롤백       | [배포](deployment.md)                                                                                                                                                                                                             |
| 응답·오류, 날짜, 하위 호환, null, Git | [오류](../../../docs/conventions/errors.md)·[날짜](../../../docs/conventions/dates.md)·[호환](../../../docs/conventions/compatibility.md)·[nullish](../../../docs/conventions/nullish.md)·[Git](../../../docs/conventions/git.md) |

## 문서 규칙

서버 문서도 [문서 규칙](../../../docs/conventions/docs.md)을 따른다. 기준 구현 예시는 notes/memos다. 릴리스별 되돌리기는 `docs/releases/<버전>/`에 둔다.
