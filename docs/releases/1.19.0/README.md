# 1.19.0

1.19.0의 범위와 결정을 확인할 때 읽는다. 상태: 작업 중. 기준은 main `731328379`이고, 1.18.0은 아직 스토어 공개 전이라 이 묶음은 그 위에 쌓는다.

## 층

| 층                          | 내용                                                                         |
| --------------------------- | ---------------------------------------------------------------------------- |
| 01-architecture-docs        | 코드와 어긋난 규칙 정리, 새 용어                                             |
| 02-dependencies             | 라이브러리·oxlint·oxfmt·Node, CI `knip`·`db:check`, 앱 버전 1.19.0           |
| 03-server-correctness       | 중복 발송, 토큰 재사용, `readAt`, User 잠금, 오류 문서, 로그 가림, 인덱스    |
| 04-server-domain-model      | OAuthState·RewardGrant 상태 전이, 중복 규칙 합치기, 공급자 이름, 테스트 빈칸 |
| 05-server-todo-search-batch | `GET /v1/todos/search`, `POST /v1/todos/batch`                               |
| 06-app-domain-policy        | Policy에서 화면 판단을 빼고 업무 규칙만 남긴다. 동작은 그대로                |
| 07-app-icons-toast          | 아이콘 한 벌, 토스트, analytics 값 만들기 한 곳                              |
| 08-app-composer             | 작성 창, 하위 할 일, 하나 더 만들기, 글로 쓴 날짜, 이어 쓰기                 |
| 09-app-search-undo          | 검색 탭, 여러 줄 붙여넣기, 되돌리기, 화면 정리                               |
| 10-whats-new                | 1.19.0 새 기능 소개·코치마크, 출시 문서                                      |

## 결정

- 서버를 다시 쓰지 않는다. slice 47개가 이미 Aggregate Root를 갖고, 어긋난 곳만 고친다.
- 삭제 되돌리기는 앱이 6초 늦게 보낸다. 앱이 뒤로 가면 바로 보낸다. 서버 복구 API는 만들지 않는다.
- TypeScript 7, RevenueCat 12, Firebase 27, `@babel/runtime` 8은 [dependabot 설정](../../../.github/dependabot.yml)의 사유가 남아 있는 한 올리지 않는다.
- 검색은 본인 할 일 제목만이다. `userId` 조건 + escape한 `ilike` + keyset이고 확장(`pg_trgm`)은 쓰지 않는다.
- 이미지 첨부·웹·어드민·A/B는 쓸 곳이 생길 때 만든다. 빈 폴더·빈 포트를 두지 않는다.

## 배포할 때 손으로 할 것

- 서버의 Nginx 사이트 설정을 [정본](../../../scripts/ops/nginx/api.aido.kr.conf)으로 바꾼다. 검색 API가 나가기 전에 해야 검색어가 access log에 남지 않는다. 방법은 [서버 설정](../../../apps/api/docs/deployment.md#서버-설정과-관리)이다. error log는 형식을 바꿀 수 없어 요청이 거절되거나 upstream이 실패한 줄에는 query가 남는다.
- `Todo_categoryId_idx`는 미리 `CONCURRENTLY`로 만들지 않아도 된다. 운영 읽기 전용 확인에서 색인을 만드는 동안의 쓰기 잠금이 문제 되지 않는 크기였다. migration 네 개가 한 트랜잭션이라 `lock_timeout`에 걸리면 모두 롤백되고 옛 API가 계속 응답하므로 배포를 다시 실행한다.
