# 1.19.0

1.19.0의 범위와 결정을 확인할 때 읽는다. 상태: 2026-12-23 서버를 운영에 배포했고 스토어 제출 전이다. 기준은 main `731328379`(1.18.0)이다.

## 층

| 층                          | 내용                                                                           |
| --------------------------- | ------------------------------------------------------------------------------ |
| 01-architecture-docs        | 코드와 어긋난 규칙 정리, 새 용어                                               |
| 02-dependencies             | 라이브러리·oxlint·oxfmt·Node, CI `knip`·`db:check`, 앱 버전 1.19.0             |
| 03-server-correctness       | 중복 발송, 토큰 재사용, `readAt`, User 잠금, 오류 문서, 로그 가림, 인덱스      |
| 04-server-domain-model      | OAuthState·RewardGrant 상태 전이, 중복 규칙 합치기, 공급자 이름, 테스트 빈칸   |
| 05-server-todo-search-batch | `GET /v1/todos/search`, `POST /v1/todos/batch`                                 |
| 06-app-domain-policy        | Policy에서 화면 판단을 빼고 업무 규칙만 남긴다. 동작은 그대로                  |
| 07-app-icons-toast          | 아이콘 한 벌, 토스트, analytics 값 만들기 한 곳                                |
| 08-app-search-undo          | 할 일 검색, 되돌리기, 화면 정리                                                |
| 09-app-composer             | 작성 창, 하위 할 일, 하나 더 만들기, 글로 쓴 날짜, 이어 쓰기, 여러 줄 붙여넣기 |
| 10-whats-new                | 1.19.0 새 기능 소개·코치마크, 출시 문서                                        |
| 11-cleanup                  | 안 쓰는 코드·테스트·문서 정리, 웹 소셜 로그인 PKCE                             |
| 12-local-load               | 테스트 worker와 turbo 동시 작업 수를 코어에 맞춰 묶는다                        |
| 13-layout-polish            | 빈 안내·버튼·체크박스의 간격과 정렬                                            |
| 14-billing-report-memo      | 결제 유예 안내, 리포트 이어 받기, 메모 글자 수                                 |
| 15-recovery-copy            | 실패한 화면 다시 받기, 막힌 화면의 버튼과 안내 문구 통일                       |
| 16-code-rules               | 날씨 위치 되풀이 읽기 수정, 업무 규칙과 화면 판단의 자리 정리                  |
| 17-sheet-links              | 시트 위에 링크·알림 화면이 열릴 때 멈춤 수정, 긴 메모 첫 줄                    |
| 18-composer-design          | 작성 창 한 모양, 글로 쓴 날짜 형광펜과 일본어, iPad·Duo 시트                   |

## 결정

- 서버를 다시 쓰지 않는다. slice 47개가 이미 Aggregate Root를 갖고, 어긋난 곳만 고친다.
- 삭제 되돌리기는 앱이 6초 늦게 보낸다. 앱이 뒤로 가면 바로 보낸다. 서버 복구 API는 만들지 않는다.
- TypeScript 7, RevenueCat 12, Firebase 27, `@babel/runtime` 8은 [dependabot 설정](../../../.github/dependabot.yml)의 사유가 남아 있는 한 올리지 않는다.
- 검색은 본인 할 일 제목만이다. `userId` 조건 + escape한 `ilike` + keyset이고 확장(`pg_trgm`)은 쓰지 않는다.
- 글로 쓴 날짜는 앱 언어가 아니라 제목에 쓴 글자로 한국어·영어·일본어를 고른다. 규칙으로만 읽고 AI를 쓰지 않는다. 뜻이 둘 이상이면 읽지 않는다. 앱 화면 언어는 그대로 ko·en이다.
- 이미지 첨부·웹·어드민·A/B는 쓸 곳이 생길 때 만든다. 빈 폴더·빈 포트를 두지 않는다.

## 배포할 때 손으로 할 것

- 서버의 Nginx 사이트 설정을 [정본](../../../scripts/ops/nginx/api.aido.kr.conf)으로 바꾼다. 검색 API가 나가기 전에 해야 검색어가 access log에 남지 않는다. 방법은 [서버 설정](../../../apps/api/docs/deployment.md#서버-설정과-관리)이다. error log는 형식을 바꿀 수 없어 요청이 거절되거나 upstream이 실패한 줄에는 query가 남는다.
- `Todo_categoryId_idx`는 미리 `CONCURRENTLY`로 만들지 않아도 된다. 운영 읽기 전용 확인에서 색인을 만드는 동안의 쓰기 잠금이 문제 되지 않는 크기였다. migration 네 개가 한 트랜잭션이라 색인을 만드는 동안 `OAuthState`·`BroadcastCampaign` 잠금도 유지돼 웹 소셜 로그인도 그만큼 기다린다. `lock_timeout`에 걸리면 모두 롤백되고 옛 API가 계속 응답하므로 배포를 다시 실행한다.
- 새 기능 소개는 스토어 공개에 앞서 2026-12-23에 미리 바꿨다. 운영 env `FEATURE_DISCOVERY_CAMPAIGN_ID`를 `feature-discovery-1.19.0`으로, `FEATURE_DISCOVERY_MIN_APP_VERSION`을 `1.19.0`으로, `FEATURE_DISCOVERY_LAUNCHED_AT`을 그날 0시(한국 시간)로 두었다. 1.18.0 앱은 이 캠페인을 몰라 1.18.0 소개를 자동으로 열지 않는다(목록에서는 열린다). 절차는 [새 기능 출시](../../../apps/mobile/docs/whats-new-release.md#출시-체크리스트)다.

## 출시 때 바꿀 값

- `RELEASE_1_19_0.releasedOn`(`apps/mobile/src/features/app-config/whats-new/constants/releases.constants.ts`)은 `2026-12-23`이다. 스토어 공개일이 다르면 랜딩 패치 노트와 함께 바꾼다. 목록 줄의 "○월 ○일 업데이트"에 그대로 보인다.
- 스토어 출시 노트(`apps/mobile/store-metadata/1.19.0/release.json`과 `listing/*/release_notes.txt`)는 이 묶음에 든 기능만 적었다. 빠진 층이 있으면 그 줄과 소개 마무리 문구(`v1_19_0.finish.description`)를 함께 고친다.
