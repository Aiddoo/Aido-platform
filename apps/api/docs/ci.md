# 서버 CI

PR 또는 배포 검증을 준비할 때 참고한다. 정본은 [ci.yml](../../../.github/workflows/ci.yml), [setup action](../../../.github/actions/setup/action.yml), [dependency scope](../../../scripts/ci/dependency-scope.mjs)다.

## 실행 범위

CI는 `main`을 향한 PR(draft 제외), `main` push, 수동 실행에서 돈다. stack은 맨 아래 PR만 `main`을 향하므로 위층 PR에는 CI가 없다. 위층의 누적 tree는 tip을 push할 때 pre-push 훅(정적 검사·typecheck·단위·통합·계약·build)이 검증하고, stack을 합친 뒤 `main` push CI가 이미지 발행 전에 같은 검사를 다시 돈다. `main` CI가 실패하면 이미지 발행과 배포가 멈춘다.

PR은 base와 검증 대상 merge 커밋을 비교한다. `main` push는 [이전 CI 실행](../../../scripts/ci/push-bases.mjs)에서 두 기준을 찾는다. 최근 성공한 `main` 실행 100개 중 같은 저장소의 이전 실행만 본다. 재실행 때도 대상 커밋의 조상인지 확인한다.

- 일반 검증은 마지막으로 성공한 push 이후의 변경을 본다. 모바일만 바꾼 push가 성공한 뒤 문서만 바뀌면 모바일을 다시 검사하지 않는다.
- 이미지 발행은 `Build & Push Image`가 성공한 마지막 push 또는 수동 실행 이후의 API 변경을 본다. 발행에 실패하거나 실행이 취소되면 다음 push가 문서만 바꿔도 미발행 API를 검증한 뒤 발행한다.

검증 범위는 일반 변경과 미발행 API에 필요한 검사를 합쳐 정한다. `apps/api`, migration tooling, 운영 compose와 배포 스크립트는 API 범위다. 두 구간 중 어디서든 `packages/api` 계약이 바뀌면 서버와 모바일을 모두 검사한다. 이동은 삭제와 추가로 나눠 양쪽 경로를 본다.

수동 실행, 기준 누락, 조회·비교 실패 때는 전체를 검증한다. 발행 기준이 없으면 `main`에서 전체 검증이 성공해야 발행한다. 생성기 코드·템플릿이 바뀌거나 비교 기준이 없으면 [생성기 검사](new-feature.md)도 실행한다. CI 스크립트·workflow·설치 action을 바꾸면 `CI Scope`에서 `node --test scripts/ci/*.test.mjs`를 실행한다.

## API 작업 흐름

| Job                | 역할                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI Scope           | 검증 범위와 이미지 발행 여부를 따로 정한다.                                                                                                                                     |
| Dependency Review  | PR에서 high 이상 취약 의존성이 새로 들어오는지 검사한다.                                                                                                                        |
| Lint, Test & Build | 한 번의 설치로 lint·format·문서·audit·이름·의존 경계·미사용 코드·타입·테스트를 검사한다. API 범위는 배포 스크립트·마이그레이션 일관성도 검사하고 서버와 의존 패키지를 빌드한다. |
| Docs Check         | 검증할 코드가 없으면 루트 도구만 설치해 `pnpm docs:check`를 실행한다. 경보 문서가 바뀌면 API 의존성도 설치한다.                                                                 |
| Build & Push Image | 같은 실행의 검증이 성공하면 `main`의 발행 대상 커밋으로 ARM64 API·migrate 이미지를 빌드하고 스캔한 뒤 발행한다.                                                                 |

[경보 문서](alerts.md)가 바뀌면 [카탈로그 검사](../src/shared/application/alerts/alert-catalog.spec.ts)를 실행한다. 문서만 바뀌면 `Docs Check`에서 이 파일만 추가로 검사한다. 모바일도 바뀌면 `Lint, Test & Build`에서 검사한다. API 단위 테스트가 돌 때는 그 안에 포함된다. 경보 문서 변경만으로 이미지를 발행하지 않는다.

테스트 작업은 `turbo run test test:node test:integration test:contract --concurrency=1`로 하나씩 실행한다. `test:contract`는 출시 앱이 strict로 읽는 [app-config의 실제 응답](../test/e2e/app-config/app-config-released-client.e2e-spec.ts)도 검사한다. 로컬에서 `pnpm test:e2e`로 전체 E2E를 실행했으면 계약 검사를 따로 반복하지 않는다.

공식 setup action은 `.nvmrc` Node.js 버전, packageManager의 pnpm 버전, frozen lockfile과 pnpm cache를 사용한다. API만 영향이 있으면 API·migration tooling의 dependency closure를 설치하고 필요한 contract를 emit한다. 이 범위의 knip은 루트·`apps/api`·`tooling/*`만 본다(모바일까지 보려면 모바일 의존성이 필요하다). GitHub Actions는 버전 주석과 commit SHA로 고정하며 업데이트의 정본은 workflow다.

CI는 PostgreSQL service를 띄우지 않는다. 통합·계약 테스트는 러너(로컬은 훅)의 Docker에서 Testcontainers(또는 `AIDO_TEST_POSTGRES_URL`)로 무작위 `aido_test_<run-id>` DB를 만들고 자신이 만든 DB만 정리한다. 유료 vendor 호출은 기본 테스트에 넣지 않는다.

`CI Scope`만 `filter: blob:none`으로 이력을 받는다. 검증 job은 현재 커밋만 받는다. 단일 앱은 해당 workspace, 공유 계약만 바뀐 PR은 `--filter=...@aido/api`로 계약과 이를 사용하는 패키지를 검사한다. 여러 패키지로 옮긴 파일과 루트 변경은 전체를 검사한다. 서버 빌드는 서버·migration과 의존 패키지를 지정한다.

`main` 검증은 로컬 pre-push가 올린 Turbo 원격 캐시를 재사용한다. `test:integration`·`test:contract`는 `src/**`·`test/**`·`drizzle/**`·설정 파일을 입력으로 캐시되며, 결과에 영향을 주는 `TZ`·`BROADCAST_RECIPIENT_COUNT`는 `env`로 해시에 넣는다. Docker build cache는 도구 기본 경로를 사용한다.

## 로컬 검증과 완료 기록

작업 중에는 변경한 동작의 target test와 필요한 lint/type/format을 실행하고, source가 바뀌지 않은 성공 검사를 반복하지 않는다. pre-push 훅은 통합·계약 테스트에서 공개 HTTP·OpenAPI·출시 앱 지문과 실제 DB 트랜잭션을 검사한다. 로컬 결과에는 command, source revision, seed, 파일/테스트 수, 실패·재실행 사유와 한계를 남긴다. coverage나 SDK schema 통과를 실제 vendor 품질/운영 배포 완료로 표현하지 않는다.

수동 performance project와 승인된 유료 AI 평가는 일반 CI 밖의 별도 근거다. 배포 승인은 [배포 문서](deployment.md)의 동일 SHA 이미지·마이그레이션·health 절차를 따른다.

## 의존성·이미지 보안 검사

- workflow 기본 권한은 `contents: read`이고 job이 필요한 권한만 더한다. 범위·검증·문서 job은 checkout 인증 정보를 남기지 않는다.
- `TURBO_TOKEN`·`TURBO_TEAM`은 `main` push와 `main` 수동 실행에서 원격 캐시를 쓰는 Turbo 단계에만 전달한다. 모든 PR과 설치 중 postinstall은 원격 캐시 없이 실행한다.
- 출처 증명은 GitHub attestations API에만 저장하고 registry에는 올리지 않는다(GHCR 버전 보존 개수 유지). deploy workflow가 두 이미지를 `gh attestation verify`로 확인해 `main`의 `ci.yml`이 그 커밋으로 빌드한 이미지만 배포한다.
- CodeQL(actions, JavaScript/TypeScript)은 PR마다 돌리지 않고 기본 브랜치를 주 1회 스캔한다([codeql.yml](../../../.github/workflows/codeql.yml)). schedule은 저장소 기본 브랜치에서만 돌므로 기본 브랜치는 `main`이어야 한다.

- `pnpm audit --prod --audit-level high`가 high 이상 취약점을 막는다. 패치 버전이 없어 위험을 수용한 advisory는 `pnpm-workspace.yaml`의 `audit.ignore`에 사유·제거 조건 주석과 함께 둔다. 지금 수용한 advisory와 사유는 그 파일의 주석이 정본이다.
- API와 migrate를 Trivy로 검사해 수정 가능한 HIGH·CRITICAL이 없을 때만 발행한다. 두 실행 태그의 ARM64 manifest를 [Docker Bake의 `containerimage.digest`](https://docs.docker.com/reference/cli/docker/buildx/bake/#metadata-file)와 대조한 뒤 SHA 태그를 발행한다. 두 SHA 태그도 같은 digest를 가리킬 때만 서명한다. [재배포와 보존 정책](deployment.md#롤백의-범위)을 따른다.
