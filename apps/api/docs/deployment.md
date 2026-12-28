# 서버 배포와 롤백

배포를 준비하거나 장애로 이전 이미지를 복구할 때 참고한다. 정본은 [deploy workflow](../../../.github/workflows/deploy.yml), [배포 스크립트](../../../scripts/deploy.sh), [production compose](../../../docker-compose.prod.yml), [Dockerfile](../Dockerfile)이다. 문서의 절차와 로컬 검증은 실제 운영 적용 완료의 증거가 아니다.

## 로컬 실행

`.nvmrc`의 Node.js와 루트 `packageManager`의 pnpm과 Docker Compose V2를 사용한다. 개발 compose는 [`docker-compose.yml`](../../../docker-compose.yml) 하나다. `pnpm docker:up`은 DB(host 5433)만 띄우고, profile `api`를 주면 같은 DB에 migrate → API까지 띄운다. migrate·API 컨테이너는 `apps/api/.env.development`를 읽고 DB 주소만 compose 네트워크의 `db`로 덮는다. 포트(`DB_PORT`·`API_HOST_PORT`)는 셸 env로 바꾼다.

```sh
cp apps/api/.env.example apps/api/.env.development
docker compose --profile api up -d --build
docker compose --profile api logs -f api
```

개발 compose는 DB health→migrate 완료→API 순서이고 source volume으로 재시작을 지원한다. 운영 compose는 서버에서 `scripts/deploy.sh`만 실행한다. production compose는 원격 migration을 허용하므로 로컬에서 띄우지 않는다(로컬 `apps/api/.env`는 운영 값 사본이다).

## 배포 흐름 (Blue-Green)

main의 API 영향 변경에서 CI 검증이 성공하면 ARM64 API와 migrate 이미지를 같은 40자리 SHA 태그로 GHCR에 발행한다. deploy workflow는 이미지 발행 job 성공 여부와 두 태그, 출처 증명([CI](ci.md#의존성이미지-보안-검사))을 확인한 뒤 해당 SHA를 배포하고, 끝나면 Nginx가 가리키는 슬롯의 이미지 태그가 그 SHA인지 본다. 배포 시점의 main HEAD를 임의로 대신 쓰지 않는다. API 영향이 없어 image job을 건너뛴 run은 자동 배포하지 않는다.

API 컨테이너 자리는 둘이다: blue(`127.0.0.1:8080`)와 green(`127.0.0.1:8081`). 평소에는 Nginx가 가리키는 한 슬롯만 떠 있고, 지금 어느 슬롯이 살아 있는지는 `/etc/nginx/aido-api-upstream.inc` 한 줄이 정한다.

migration 뒤 빈 슬롯에 API를 띄운다. Docker와 `/health`가 정상이면 upstream을 바꾸고 `nginx -t`와 reload를 실행한다. 이전 요청이 모두 끝나면 기존 API를 종료한다.

- 같은 작업 계약을 쓰는 두 버전은 이 순서로 한 번만 전환한다. 겹치는 동안 두 프로세스가 DB를 함께 쓰므로 [기존 코드와 호환되는 migration](architecture/persistence.md#마이그레이션)만 적용한다.
- Nginx가 새 설정을 읽지 못하거나 전환한 서버가 응답하지 않으면 기존 슬롯의 작업 계약과 상태를 확인해 라우팅을 복구한다. 요청이 끝났는지 확인할 수 없으면 두 슬롯을 유지한다.
- 배포가 끊긴 뒤 응답 슬롯에 장애가 있으면 다음 실행이 정상 슬롯으로 라우팅을 복구한 뒤 중단한다. 응답이 정상인지 확인한 뒤 같은 SHA로 다시 배포해 전환을 마친다.
- 전환 중 메모리 캐시는 프로세스별로 따로다. 이때 토큰을 교체한 기기는 기존 캐시가 만료될 때까지 이전 토큰으로 푸시가 갈 수 있다.
- 대량 공지를 보내는 중에는 배포하지 않는다. 두 프로세스가 함께 보내면 Expo 초당 한도를 넘을 수 있다([확장](scaling.md#인스턴스를-2대-이상으로-늘릴-때)).

### 호환되지 않는 워커 교체

이전 워커가 발송 목적이나 기기별 처리 결과를 잃을 수 있으면 [작업 계약 번호](../../../scripts/ops/worker-contract.sh)를 올린다. pg-boss의 DB 스키마 번호와 구분한다. 배포 스크립트는 기존 두 슬롯을 다음 순서로 재사용한다.

1. 새 이미지로 임시 API를 연다. `JOB_WORKER_HANDOFF=true`이면 큐를 소비하지 않고 정기 작업을 등록하지 않는다. 광고성 관리자 요청에는 `503 ADMIN_1406`을 돌려준다. 목적을 생략한 일반 공지는 받는다.
2. 임시 API로 트래픽을 옮긴다. Nginx가 받던 요청이 끝나면 이전 API를 종료하고 컨테이너가 남지 않았는지 확인한다.
3. `~/apps/deploy-state/worker_contract`에 최소 작업 계약을 기록한 뒤 빈 슬롯에서 워커를 켠다. 이미지·역할·상태를 확인하고 트래픽을 옮긴다. 임시 API 종료 뒤 최종 확인을 마쳐야 `last_deployed_sha`를 바꾼다.

3단계에서 기동에 실패하면 HTTP는 임시 API가 받지만 워커가 없다. 즉시 같은 SHA를 다시 배포한다. 정상 워커가 이미 떴으면 다시 쓰고, 같은 계약의 다른 SHA가 전환 중이면 그 배포부터 마친다. 알림은 최대 15분까지 따라잡는다. 운영자가 최소 계약 파일을 지우거나 옛 워커를 직접 켜면 재발송 위험이 있다.

deploy workflow는 같은 저장소의 main push/dispatch로 끝난 CI run만 배포한다. 접속은 러너의 OpenSSH이고 host key는 `EC2_SSH_HOST_KEYS` secret(서버 `/etc/ssh/ssh_host_*_key.pub`의 `종류 키` 줄)으로 고정한다. 없으면 배포가 시작되지 않는다. 서버를 새로 만들어 host key가 바뀌면 `ssh <서버> 'for f in /etc/ssh/ssh_host_*_key.pub; do cut -d" " -f1,2 "$f"; done' | gh secret set EC2_SSH_HOST_KEYS`로 다시 넣는다. 토큰은 stdin 스크립트로만 넘긴다.

서버 repository는 `~/apps/Aido-platform`, 배포 상태는 `~/apps/deploy-state`다. workflow와 서버 `flock`이 동시 배포를 막는다. script는 작업 tree SHA·기존 배포 ancestry·운영 env(`apps/api/.env`, 600)를 확인한다. 이미지는 GHCR의 SHA 태그를 pull만 하고(`--pull never`로 준비된 이미지만 기동) 서버에서 빌드하지 않는다. 성공 뒤 현재와 직전 배포 이미지만 남긴다.

API container는 내부 포트 8080, memory 512M/CPU 1, Node heap 384MiB이고 읽기 전용 루트(`/tmp`만 tmpfs)·capability 전부 제거·`no-new-privileges`로 돈다. 공개 경로는 host Nginx→loopback API 한 홉이다. 컨테이너에는 docker bridge 게이트웨이(사설 주소)로 닿아 HTTP 어댑터가 loopback·사설 대역 peer의 `X-Forwarded-For`만 믿고 Nginx가 붙인 클라이언트 IP를 `request.ip`로 쓴다(전제는 [보안](security.md#서버와-네트워크)). 인증 전 요청 한도가 이 값으로 센다. HTTP 어댑터·proxy를 바꾼 배포 뒤에는 다음을 본다.

- 새 `Session`·`LoginAttempt` 행의 `ipAddress`가 게이트웨이·loopback 주소가 아닌 실제 접속 IP다. `X-Forwarded-For`를 꾸며 보낸 로그인 시도도 실제 접속 IP로 남는다.
- Sentry 트랜잭션 이름이 `GET /v1/todos/:id`처럼 경로 템플릿으로 남는다(실제 id가 든 URL이 아니다).

## 수동 배포

CI가 이미지를 만들지 않은 커밋(API 범위 밖 변경)을 배포하려면 `gh workflow run ci.yml --ref main`으로 CI를 다시 돌린다. 이미지가 발행되면 deploy workflow가 이어서 배포한다.

Actions를 쓸 수 없을 때만 Mac에서 빌드한다. 서버(메모리 2GB)에서 빌드하면 swap을 쓰고 BuildKit cache가 쌓여 dockerd 메모리가 커진다. 빌드 정의는 CI와 같은 [docker-bake.hcl](../../../docker-bake.hcl) 하나다.

1. Mac: `origin/main`에 있는 커밋을 변경 없는 tree로 checkout하고 `docker login ghcr.io`(write:packages)를 해 둔다. CI와 같은 기준의 trivy 검사를 통과한 이미지만 올린다.

   ```sh
   git switch main && git pull --ff-only && git status --short   # 출력이 없어야 한다
   export TAG=$(git rev-parse HEAD)
   docker buildx bake -f docker-bake.hcl
   for image in api migrate; do
     trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 "ghcr.io/aiddoo/aido-platform-$image:$TAG" \
       && docker push "ghcr.io/aiddoo/aido-platform-$image:$TAG" || break
   done
   ```

2. 서버: 같은 SHA로 배포한다.

   ```sh
   export DEPLOY_SHA=배포할_40자리_SHA
   cd ~/apps/Aido-platform
   (
     set -euo pipefail
     flock -n 9
     [[ "$DEPLOY_SHA" =~ ^[0-9a-f]{40}$ ]]
     git fetch origin main
     git merge-base --is-ancestor "$DEPLOY_SHA" origin/main
     git show "$DEPLOY_SHA:scripts/ops/worker-contract.sh" | bash
     git reset --hard "$DEPLOY_SHA"
     DEPLOY_LOCK_HELD=1 bash scripts/deploy.sh
   ) 9>~/apps/deploy-state/deploy.lock
   ```

수동 이미지에는 CI attestation이 없어 deploy workflow로는 배포할 수 없고(위 2번처럼 서버에서 배포한다), GHCR 보존 개수 정리는 다음 CI image job이 한다.

**서버 GHCR 읽기 토큰 (1회)**: `read:packages`만 가진 classic PAT를 만료일을 정해 만들고 서버에 소유자 전용 파일로 둔다. 토큰을 명령 인자·shell history에 남기지 않는다. 로그인에 실패하면 `GHCR_USER=<GitHub 로그인>`을 앞에 붙인다. 이미지가 이미 서버에 있으면(직전 버전 롤백) 토큰 없이 배포된다.

```sh
install -m 600 /dev/null ~/apps/deploy-state/ghcr-read-token
read -rs t && printf '%s\n' "$t" > ~/apps/deploy-state/ghcr-read-token; unset t
```

## DB 전환: API보다 먼저 적용

migrate 이미지(`tooling/database-migrate`)는 Drizzle 마이그레이션 폴더와 DB guard만 가진다. 규칙은 [영속성](architecture/persistence.md#마이그레이션)을 따른다.

`migrate.mjs`는 API·pg-boss URL을 먼저 검증한 뒤 pg-boss migration, Drizzle migration 순서로 실행한다. 원격 DB는 의도한 배포의 `AIDO_ALLOW_REMOTE_DB=1`일 때만 허용하며, DDL lock_timeout은 5초다. Drizzle은 미적용 마이그레이션을 한 트랜잭션에서 돌려 하나라도 실패하면 모두 되돌아가고 이전 API가 그대로 돈다. migrate 동안에도 이전 API가 트래픽을 받는다.

| DB 상태                       | 처리                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| 빈 DB                         | baseline부터 모든 마이그레이션 적용                                                           |
| Drizzle 기록이 있는 DB(운영)  | 아직 적용하지 않은 마이그레이션만 적용                                                        |
| Drizzle 기록이 없는 오래된 DB | 지원하지 않는다. 로컬 개발 볼륨이면 `docker compose … down -v`로 지우고 빈 DB에서 다시 만든다 |

## Job과 종료

durable job은 PostgreSQL(pg-boss)만 쓴다. Redis는 `CACHE_TYPE=redis`·`PUSH_RATE_LIMIT_BACKEND=redis`를 고른 경우에만 연결한다.

job runtime의 기본 graceful 종료 대기는 `JOB_SHUTDOWN_TIMEOUT_MS=90000`이며 production Compose의 `stop_grace_period`는 120초다. 기본 작업 대기 뒤 HTTP·자원 종료 여유를 둔다. 종료 대기를 더 길게 설정한다면 Compose 유예도 함께 늘린다. 제한 시간을 넘는 작업의 완료나 모든 background 작업의 drain까지 보장하는 설정은 아니다. 실제 적용 값과 active 작업 상태는 배포 후 확인한다.

delivery fence·receipt·남는 전달 한계는 [푸시 발송](push-delivery.md#deliveryreceipt)에 있다. 배포 중 리마인더·푸시를 잃지 않는 기준은 [작업과 이벤트](architecture/jobs-and-events.md#배포-중-내구성)에 있다.

배포 시각: 03:00~04:30 KST(일간 정리 작업)와 07:00~08:00 KST(아침 리마인더 몰림)를 피한다. 놓친 실행은 `missed`·워터마크가 보완하지만 사용량이 적은 시간을 고른다.

## 롤백의 범위

이전 이미지가 현재 작업 계약과 DB 스키마를 모두 지원할 때만 되돌린다. workflow에서 SHA와 force를 지정한다. 서버에서 복구할 때는 `export FORCE_DEPLOY=1`을 설정한 뒤 [수동 배포](#수동-배포) 2번을 따른다. force는 커밋 순서 검사만 해제한다. 작업 계약 검사는 checkout 전에 잠금 안에서 실행한다.

- 작업 계약이 없거나 최소 번호보다 낮은 SHA는 배포할 수 없다. 새 작업을 읽을 수 있는 커밋에 수정 사항을 적용해 배포한다.
- 이미지 교체는 이미 적용한 업무 데이터나 pg-boss 스키마를 되돌리지 않는다. 현재 스키마에서 시작하지 못하는 이미지도 배포 대상에서 제외한다.

배포 순서는 서버 → 안정화 확인 → 앱이다. 모바일은 최신 서버 응답만 읽으므로 앱 출시 뒤에는 서버를 그 릴리스 이전으로 되돌리지 않고 수정 배포로 대응한다. 릴리스마다 다른 되돌리기 SQL·배포 전 건수 확인은 그 릴리스 문서(`docs/releases/<버전>/`)에 둔다.

모든 과거 이미지의 스키마·동작 호환을 보장하지 않는다. 파괴적 DDL·데이터 변환의 되돌리기는 별도 forward migration 또는 검토된 복구 절차가 필요하다. DB를 drop하지 않는다.

새 cursor를 발급한 API를 이전 형식으로 되돌리면 클라이언트가 첫 페이지부터 다시 조회해야 할 수 있다. 공개 routing/payload·개인정보 보정처럼 API와 스키마가 함께 바뀌는 릴리스는 그 릴리스 노트(`docs/releases`)의 제한을 함께 확인한다.

## 서버 설정과 관리

호스트 설정의 정본은 저장소에 있다. 서버를 새로 만들거나 파일을 고쳤을 때 아래대로 설치한다.

| 정본                                                                            | 설치 위치                                        | 반영                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------- |
| [Nginx 사이트](../../../scripts/ops/nginx/api.aido.kr.conf)                     | `/etc/nginx/sites-available/api.aido.kr`         | `sudo nginx -t && sudo systemctl reload nginx`      |
| [Docker 데몬](../../../scripts/ops/docker-daemon.json)                          | `/etc/docker/daemon.json`                        | `sudo dockerd --validate --config-file …` 뒤 재시작 |
| [자동 보안 패치·재부팅](../../../scripts/ops/host/apt-unattended-upgrades.conf) | `/etc/apt/apt.conf.d/52aido-unattended-upgrades` | 다음 실행부터                                       |
| [저널 크기](../../../scripts/ops/host/journald.conf)                            | `/etc/systemd/journald.conf.d/aido.conf`         | `sudo systemctl restart systemd-journald`           |
| [SSH](../../../scripts/ops/host/sshd.conf)                                      | `/etc/ssh/sshd_config.d/10-aido.conf`            | `sudo sshd -t && sudo systemctl reload ssh`         |

- Nginx를 처음 설치할 때는 살아 있는 슬롯 파일을 먼저 만든다: `echo 'server 127.0.0.1:8080;' | sudo tee /etc/nginx/aido-api-upstream.inc`. 이후에는 배포 스크립트만 이 파일을 쓴다. 인증서는 certbot(`certbot.timer`, nginx 플러그인)이 갱신한다. Nginx 설정을 바꾼 뒤에는 `sudo certbot renew --dry-run`으로 갱신이 되는지 본다. 바꾸기 전 파일을 `~/backups/nginx/`에 복사해 두고, 문제가 생기면 그 파일로 되돌려 다시 읽힌다.
- OS 보안 패치는 `unattended-upgrades`가 매일 적용하고, 재부팅이 필요한 패치는 05:00 KST(20:00 UTC)에 스스로 재부팅한다. 재부팅은 1분 안팎 멈추고 컨테이너는 `restart: unless-stopped`로 다시 뜬다. 멈춘 동안의 리마인더는 sweep이 따라잡는다([Job과 종료](#job과-종료)).
- 메모리를 비우는 cron을 두지 않는다. `free`의 buff/cache는 커널이 필요할 때 내주는 캐시다. 상한은 컨테이너 memory 512M과 Node heap 384MiB가 정한다.
- 재부팅 뒤 확인: `docker ps`(healthy), 살아 있는 슬롯의 `/health`, 5분 안에 큐 작업이 completed로 쌓이는지, `free -m`(스왑).
- DB 백업은 서버 cron(03:00 UTC)이 [backup-database.sh](../../../scripts/ops/backup-database.sh)를 저장소 경로에서 바로 실행한다(`0 3 * * * bash ~/apps/Aido-platform/scripts/ops/backup-database.sh >> ~/backups/backup.log 2>&1`). 접속 주소·S3 경로는 `~/apps/backup.env`(권한 600), 비밀번호는 `~/.pgpass`에 둔다. RDS 자동 백업(7일)과 따로 도는 두 번째 사본이다.
- 백업 버킷은 버전 관리를 켜 두고 [수명주기](../../../scripts/ops/s3/backup-lifecycle.json)가 지운다: `daily/`는 30일 뒤 만료하고, 만료되거나 지운 파일의 옛 버전은 버킷 전체에서 7일 뒤 완전히 지운다(`aws s3api put-bucket-lifecycle-configuration --bucket <버킷> --lifecycle-configuration file://scripts/ops/s3/backup-lifecycle.json`). 옛 버전 규칙이 없으면 만료된 덤프가 숨겨진 채 계속 남는다. 서버 역할은 올리기·읽기·목록만 갖고 지우지 못한다.
- DB 접속 계정은 둘이다. API와 pg-boss는 최소 권한 역할 `aido_app`(`apps/api/.env`의 `DATABASE_URL`)으로 붙어 행을 읽고 쓰기만 한다. migration은 소유자 계정으로 돌고 그 주소는 `apps/api/.env.migrate`(`DATABASE_URL` 한 줄, 권한 600)에만 둔다. API 컨테이너는 이 파일을 받지 않는다. 역할의 정본은 [app-role.sql](../../../scripts/ops/db/app-role.sql)이고 소유자 계정으로 실행한다. 소유자가 migration으로 만드는 새 테이블에는 기본 권한이 자동으로 붙고, `public`·`pgboss` 밖에 schema를 새로 만들면 그 파일에 더한다.
- AWS 경보는 CloudWatch 여섯 개이고 SNS 토픽 `aido-alerts`(이메일)로 간다. RDS 이벤트 구독 `aido-db-events`도 같은 토픽으로 받되 손댈 일이 있는 분류(`failure`·`failover`·`low storage`·`recovery`·`notification`)만 받는다. `maintenance`·`availability`는 유지보수 창마다 단계별로 여러 통 오므로 받지 않는다. 예정에 없던 DB 중단은 Sentry Uptime(`/health`가 DB 끊김에 503)이 잡는다.

  | 경보                           | 울리는 조건                   | 뜻                                             |
  | ------------------------------ | ----------------------------- | ---------------------------------------------- |
  | `aido-ec2-status-check-failed` | 상태 검사 실패가 2분 이어짐   | 인스턴스나 호스트 장애                         |
  | `aido-ec2-cpu-surplus-credits` | 초과 CPU 크레딧이 15분 이어짐 | 크레딧을 다 써서 초과분이 과금된다             |
  | `aido-rds-swap-high`           | 스왑 256MB 초과가 15분 이어짐 | 메모리 부족. 인스턴스를 한 단계 올릴 신호다    |
  | `aido-rds-storage-low`         | 디스크 여유 4GB 미만          | 자동 확장(상한 50GB)이 따라가지 못한다         |
  | `aido-rds-cpu-high`            | CPU 80% 초과가 15분 이어짐    | 느린 쿼리나 부하 증가                          |
  | `aido-rds-connections-high`    | 연결 60개 초과가 10분 이어짐  | 한도 79에 가깝다([확장](scaling.md#확장-단계)) |

- RDS는 삭제 방지를 켜고 저장소 자동 확장 상한을 50GB로 둔다. 유지보수 창은 일요일 19:00~20:00 UTC(월요일 04:00~05:00 KST)이고 엔진·OS 패치로 몇 분 멈출 수 있다.
- EC2 메타데이터는 IMDSv2만 받고 hop 제한이 1이다. 호스트의 백업 스크립트만 인스턴스 역할을 쓰고 컨테이너는 메타데이터에 닿지 못한다.
- `REDIS_URL`은 `CACHE_TYPE=redis`로 여러 대를 운영할 때만 둔다([확장](scaling.md#인스턴스를-2대-이상으로-늘릴-때)). 큐는 pg-boss라 Redis가 필요 없다.

## 공개 버전과 env 반영

env 목록과 규칙은 [설정](configuration.md), 운영 경보를 사람에게 보내는 Sentry 규칙은 [관측](observability.md#sentry-무료-플랜-운영)에 있다.

Swagger는 개발 도구가 켜진 로컬 실행에서만 `/api/docs`, `/api/admin/docs`로 제공한다(배포된 개발서버는 열지 않는다). OS push 권한·외부 공급자 도착·LLM 의미 품질은 `/health` 성공만으로 확인되지 않는다.

스토어 공개 버전(DB `AppRelease`, `/v1/app-config/app-version`)은 앱 설정의 "버전 정보"를 누를 때만 쓰인다. 서버 값보다 낮은 앱은 그 탭에서 스토어를 연다. 앱을 열 때 뜨는 업데이트 안내나 강제 업데이트는 없고 API 접근도 막지 않는다.

- **올리기**: 플랫폼마다 그 스토어에서 실제로 업데이트를 받을 수 있게 된 뒤에 올린다. 그 전에 올리면 사용자가 스토어에 가도 "열기"만 보인다.
  - Android: 100% 출시하고 Play 화면에 업데이트가 보인 뒤. 단계 출시 대상이 아닌 기기는 업데이트를 받을 수 없다.
  - iOS: 공개(Ready for Sale) 뒤. 단계적 출시 중에도 App Store에서 직접 업데이트할 수 있다.
  - 두 값은 따로 정한다. 한쪽만 공개됐으면 그 플랫폼만 부르고 다른 쪽은 이전 공개값을 둔다.
- **반영**: 관리자 계정(role `ADMIN`)의 access token으로 플랫폼마다 관리자 API를 한 번 부른다. env를 고치거나 서버를 다시 배포하지 않고 다음 조회부터 바뀐다. 버전은 그 release의 실제 공개값(MAJOR.MINOR.PATCH)이다.
- **되돌리기**: 이전 공개값으로 다시 부른다. 끄는 방법은 두지 않는다. 1.10.0~1.15.0 앱은 꺼진 응답을 실패로 보고 "버전 정보를 확인하지 못했어요"를 띄운다.
- **새 DB**: 두 플랫폼 행이 다 있어야 켜진 응답이 나간다. 행이 없는 로컬·개발 DB는 `{ "enabled": false }`로 응답하므로 버전 확인을 보려면 두 플랫폼을 한 번씩 반영한다.
- **응답 모양**: `/v1/app-config/app-version` 응답에 칸을 더하지 않는다. 1.10.0 이후 출시 앱이 strict로 읽어 버전 확인이 실패한다([app-config-released-client.e2e-spec.ts](../test/e2e/app-config/app-config-released-client.e2e-spec.ts)). 자동·강제 업데이트 안내를 만들면 envelope 응답의 새 endpoint를 연다.

```sh
# <플랫폼>은 ios 또는 android
curl -fsS -X PUT "https://api.aido.kr/v1/admin/app-config/app-releases/<플랫폼>" \
  -H "Authorization: Bearer <관리자 토큰>" -H "Content-Type: application/json" \
  -d '{"latestVersion":"<공개 버전>"}'
curl -fsS https://api.aido.kr/v1/app-config/app-version
```

운영 env는 서버의 `~/apps/Aido-platform/apps/api/.env`(권한 600, git이 무시함) 하나다. 값은 화면에 찍지 않는다: 바꿀 때는 편집기로 고치고, 비교는 키 이름과 해시로 한다.

env를 반영할 때는 값을 고친 뒤 같은 SHA를 다시 배포한다. 새 슬롯이 새 env로 뜨고 healthy가 된 뒤에 전환하므로 끊기지 않고, env가 잘못돼 기동하지 못하면 살아 있는 API가 그대로 남는다. `docker restart`는 env_file 변경을 반영하지 않는다.

```sh
cd ~/apps/Aido-platform
DEPLOY_SHA=$(cat ~/apps/deploy-state/last_deployed_sha) bash scripts/deploy.sh
```

`docker compose config`로 확인할 때는 값이 찍히지 않게 `--quiet`를 붙인다.

PR·stack 규칙은 [Git](../../../docs/conventions/git.md)에 있다. 검증 완료·merge 완료·이미지 발행·배포 health·실제 DB verify는 각각의 결과로 기록하며, 이 문서는 아직 수행하지 않은 작업을 완료로 표시하지 않는다.
