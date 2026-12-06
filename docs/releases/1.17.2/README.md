# 1.17.2

**상태: 출시.** Google Play와 App Store 공개를 2026-12-07에 확인했다. 두 플랫폼의 `AppRelease`를 1.17.2로 올렸고 같은 날 언어별 패치 알림을 보냈다. 서버는 2026-12-06에 `main`에 합쳐 배포했다(`546001f98`). 2026-12-06의 의존성·런타임 최신화 stack(`stack/1.18.0/*`)을 담는다. 새 기능 없이 의존성·보안만 바뀌어 패치 버전으로 낸다. 앱 네이티브 의존성이 바뀌어 fingerprint가 달라지므로 1.17.1 바이너리에 EAS Update로 내지 않고 1.17.2 스토어 빌드로 낸다.

| 내용      | 문서                                                                                                                                   |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 호환 규칙 | [호환](../../conventions/compatibility.md)                                                                                             |
| 배포·롤백 | [서버 배포와 롤백](../../../apps/api/docs/deployment.md#롤백의-범위), [앱 빌드와 출시](../../../apps/mobile/docs/build-and-release.md) |
| 보류 사유 | [Dependabot 설정](../../../.github/dependabot.yml)                                                                                     |
| 이전 버전 | [1.17.1](../1.17.1/README.md)                                                                                                          |

## 엔지니어링 변경

- **런타임**: Node 26.14.0. 서버 이미지(`node:26.14.0-alpine3.25`)·CI·EAS 빌드가 같은 Node를 쓴다. EAS 빌드는 24에서 올렸다.
- **도구**: pnpm 12.27.0(빌드·에이전트 스킬 허용을 `permissions` 하나로 옮겼다. 12.26.0이 묶은 tar 7.5.24의 HIGH 권고 19건을 tar 8.1.0으로 피한다), turbo 2.11.14, oxlint 1.96.0, oxfmt 0.81.0, knip 6.52.0, lefthook 2.3.1, commitlint 21.3.0, commitizen 6.0.0.
- **서버**: NestJS 12.6.3, `@nestjs/http-client`·`@nestjs/i18n`·`@nestjs/mail` 1.0.0, nestjs-cls 7.1.0, AI SDK 7.1.1, ioredis 6.1.1(유지보수 알림 등록을 끈다), pg-boss 12.41.0, `@sentry/nestjs` 11.23.0.
- **앱**: Expo SDK 58.1 권장 버전 19개(`expo` 58.1.1·`jest-expo`·`babel-preset-expo` 포함), RevenueCat 11.1.1, TrueSheet 4.2.0, TanStack Query 5.108.6, expo-speech-recognition 58.2.0. expo-widgets 패치를 58.0.31에 맞춰 다시 만들었다. expo-notifications 58.1.11은 iOS `Notification.date`를 밀리초로 바꿨지만 앱은 이 값을 읽지 않는다.
- **보안**: `pnpm audit` 21건(치명 2·높음 13, 이미 무시하던 2건 제외)을 0건으로 줄였다. 고친 버전이 다음 메이저뿐인 빌드·테스트 도구 권고 3건은 사유를 적어 무시 목록에 더했다.
- **레거시**: deprecated API(`findFocusedRoute`, `expo-router`의 `Tabs`, `Context.Provider`, pg-boss `getJobById`, TanStack `EnsureQueryDataOptions`)와 TypeScript 6 기본값과 겹치는 tsconfig 옵션을 걷어냈다.
- **보류**: TypeScript 7, RevenueCat 12, tailwind-variants 4, `@babel/runtime` 8, Firebase 27. 사유는 Dependabot 설정에 있다.

## 서버 변경과 호환

HTTP 응답 모양은 그대로다(OpenAPI 계약 테스트 스냅샷 변경 없음). Drizzle migration은 없다.

- pg-boss job schema가 46에서 48로 오른다(nullable 칸 추가). 배포 중 옛 API(12.38.2, schema 46)는 48에서도 계속 돌지만 재시작하면 job 큐를 시작하지 못한다. migrate 뒤 배포가 실패하면 곧바로 수정 배포하거나 schema를 46으로 내린다.
- 이 배포 이전 SHA로 되돌릴 때는 `TARGET=46`으로 [롤백의 범위](../../../apps/api/docs/deployment.md#롤백의-범위) 명령을 돌린다. 로컬에서 46→48→47→46과 12.38.2의 send·fetch·complete를 확인했다.
- 런타임 역할 `aido_app`의 `pgboss.bam` 쓰기 권한 회수([app-role.sql](../../../scripts/ops/db/app-role.sql), [GHSA-hv8m-hv26-jwwv](https://github.com/timgit/pg-boss/security/advisories/GHSA-hv8m-hv26-jwwv))는 운영에 적용하지 않았다. 배포가 돌리지 않는 단계라 적용할 때는 소유자 계정으로 app-role.sql을 다시 실행하고 `SELECT has_table_privilege('aido_app', 'pgboss.bam', 'INSERT');`가 `f`인지 확인한다.
