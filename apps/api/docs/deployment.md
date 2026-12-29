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

main의 API 변경을 검증한 CI가 ARM64 API와 migrate 이미지를 같은 커밋 SHA 태그로 발행한다. 이미지 job을 건너뛴 run은 자동 배포하지 않는다.

1. deploy workflow는 같은 저장소 main의 성공한 push·수동 CI 중 `Build & Push Image`가 성공한 실행을 고른다. 신규 배포는 CI 실행과 시도별 태그 두 개를 조회하고 `저장소@sha256:…`로 [출처 증명](ci.md#의존성이미지-보안-검사)을 검증한다. 각 서명의 저장소·`ci.yml`·main·소스 SHA와 인증서의 실행 ID·시도 번호가 모두 일치해야 한다.
2. 호스트는 잠금 안에서 대상 커밋의 작업 계약을 확인한다. 배포 스크립트와 Compose 파일은 deploy workflow가 시작된 main 커밋을 쓴다. 롤백해도 이전 배포 스크립트는 실행하지 않는다.
3. 호스트에 검증한 digest의 Linux ARM64 이미지가 없으면 해당 digest만 받는다. 두 이미지의 저장소·digest와 로컬 이미지 ID를 확인한다. migration 컨테이너는 먼저 생성하고 실제 이미지 ID를 대조한 뒤 시작한다.
4. API를 시작하기 전, 트래픽 전환 전후와 최종 upstream에서 컨테이너의 이미지 ID와 워커 역할을 확인한다. 이미 실행 중인 SHA 태그 형식의 슬롯도 읽을 수 있다. 새 배포의 워커로 재사용하려면 검증한 로컬 이미지 ID까지 같아야 한다.
5. 외부 health 확인이 성공하면 별도 job이 GitHub Deployments의 `deploy:api`에 실제 커밋과 CI 실행·시도 번호, API·migrate digest를 기록한다. SSH에 전달하는 토큰에는 이 기록의 쓰기 권한이 없다. 기록 단계만 실패하면 실패한 job만 다시 실행한다.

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

### 배포 권한과 호스트 준비

- 저장소의 main 보호 규칙과 GitHub `Production` environment의 허용 브랜치가 main으로 제한됐는지 확인한다. `EC2_HOST`·`EC2_USER`·`EC2_SSH_PRIVATE_KEY`·`EC2_SSH_HOST_KEYS`는 이 environment에만 둔다. 저장소나 조직에 같은 비밀이 남으면 다른 workflow도 읽을 수 있다. 요금제에서 보호 규칙을 지원하는지 먼저 확인한다. workflow의 `if`만으로는 다른 브랜치가 바꾼 workflow를 통제할 수 없다.
- 러너의 OpenSSH는 `EC2_SSH_HOST_KEYS`에 등록한 서버 공개 키만 허용한다. 서버 교체 시 신뢰할 수 있는 접속 경로에서 `/etc/ssh/ssh_host_*_key.pub`의 키 종류와 공개 키를 확인해 갱신한다. GHCR에는 해당 실행의 임시 토큰만 stdin으로 전달한다.
- 서버 checkout은 `~/apps/Aido-platform`, 상태는 `~/apps/deploy-state`다. workflow의 동시 실행 제한과 서버 `flock`이 배포 충돌을 막는다. 성공 시 `last_deployed_sha`에는 앱 이미지의 커밋 SHA를, `history.log`에는 슬롯과 두 digest를 기록한다. 이전 배포의 이미지는 다음 교체까지 남겨 둔다.

API container는 내부 포트 8080, memory 512M/CPU 1, Node heap 384MiB이고 읽기 전용 루트(`/tmp`만 tmpfs)·capability 전부 제거·`no-new-privileges`로 돈다. 공개 경로는 host Nginx→loopback API 한 홉이다. 컨테이너에는 docker bridge 게이트웨이(사설 주소)로 닿아 HTTP 어댑터가 loopback·사설 대역 peer의 `X-Forwarded-For`만 믿고 Nginx가 붙인 클라이언트 IP를 `request.ip`로 쓴다(전제는 [보안](security.md#서버와-네트워크)). 인증 전 요청 한도가 이 값으로 센다. HTTP 어댑터·proxy를 바꾼 배포 뒤에는 다음을 본다.

- 새 `Session`·`LoginAttempt` 행의 `ipAddress`가 게이트웨이·loopback 주소가 아닌 실제 접속 IP다. `X-Forwarded-For`를 꾸며 보낸 로그인 시도도 실제 접속 IP로 남는다.
- Sentry 트랜잭션 이름이 `GET /v1/todos/:id`처럼 경로 템플릿으로 남는다(실제 id가 든 URL이 아니다).

## 수동 배포

`Deploy to EC2`는 main에서 실행한다. `sha`를 비우면 이미지 발행에 성공한 최신 main CI를 고른다. 이전 빌드는 40자리 커밋 SHA를 입력한다. 마지막 배포보다 오래된 커밋에는 [롤백 조건](#롤백의-범위)이 적용된다.

```sh
gh workflow run deploy.yml --ref main -f sha="$DEPLOY_SHA"
```

SHA를 명시하면 그 버전의 최근 정상 배포 기록부터 찾는다. 같은 SHA의 다른 빌드는 배포 로그의 GitHub deployment ID를 `deployment_id`로 함께 지정한다. 전환 중단으로 기록이 없으면 원래 배포 실행을 재시도해 그 빌드의 실행별 태그를 사용한다. 같은 SHA의 태그가 바뀌어도 기록한 두 digest를 사용하고 원래 CI 실행과 서명을 다시 확인한다. 기록이 없는 이전 버전은 기존 CI 이력·SHA 태그·두 서명이 모두 필요하다. 호스트의 축약 SHA는 출처 증명으로 쓰지 않는다.

발행된 쌍이나 서명을 확인할 수 없으면 현재 슬롯을 유지한다. 최신 main을 새로 빌드하려면 `gh workflow run ci.yml --ref main`을 실행한다. 로컬 `docker buildx bake` 결과는 배포 대상으로 쓰지 않는다. Actions를 사용할 수 없을 때는 복구 후 이 절차를 다시 실행한다.

## DB 전환: API보다 먼저 적용

migrate 이미지(`tooling/database-migrate`)는 Drizzle 마이그레이션 폴더와 DB guard만 가진다. 규칙은 [영속성](architecture/persistence.md#마이그레이션)을 따른다.

운영에서는 `apps/api/.env.migrate`에 소유자 `DATABASE_URL`을 넣는다. 배포 스크립트는 이 파일만으로 주소를 확인한 뒤 migration 생성에만 `apps/api/.env`와 합친다. 같은 키는 전용 파일이 우선한다. `PGBOSS_DATABASE_URL`이 없으면 소유자 주소로, `JOB_SCHEMA`가 없으면 `pgboss`로 실행한다. 큐 DB를 따로 쓰거나 스키마가 다르면 배포 전에 두 값을 확인한다.

Compose는 위 세 키와 `PGOPTIONS`·`NODE_EXTRA_CA_CERTS`·`AIDO_ALLOW_REMOTE_DB`만 전달한다. pg-boss 자식 프로세스는 큐 주소와 스키마, PG·CA·원격 허용 설정과 실행에 필요한 환경만 받는다. `docker compose config`에는 자격 증명이 나오므로 운영에서 확인할 때는 `--quiet`를 붙인다.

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

정상 배포가 두 쌍 쌓일 때까지는 이전 운영 이미지를 보호하기 위해 삭제를 보류한다. 이후 GHCR은 이미지별 10개 한도 안에서 최근 정상 배포한 서로 다른 두 이미지 쌍과 이번 빌드를 우선 보존한다. 이전 이미지가 현재 작업 계약과 DB 스키마를 모두 지원할 때만 되돌린다. `force`에는 대상 SHA가 필요하고 마지막 배포와의 커밋 순서 검사만 해제한다. main 이력, CI 실행·시도, 두 서명과 digest, 워커 계약은 그대로 검사한다.

```sh
gh workflow run deploy.yml --ref main -f sha="$DEPLOY_SHA" -f force=true
```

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
- DB 접속 계정은 둘이다. API와 pg-boss는 최소 권한 역할 `aido_app`(`apps/api/.env`의 `DATABASE_URL`)으로 붙어 행을 읽고 쓰기만 한다. migration은 소유자 계정으로 돌고 그 주소는 `apps/api/.env.migrate`(권한 600)의 `DATABASE_URL`에만 둔다. API 컨테이너는 이 파일을 받지 않는다. 역할의 정본은 [app-role.sql](../../../scripts/ops/db/app-role.sql)이고 소유자 계정으로 실행한다. 소유자가 migration으로 만드는 새 테이블에는 기본 권한이 자동으로 붙고, `public`·`pgboss` 밖에 schema를 새로 만들면 그 파일에 더한다.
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

API 설정은 서버 `~/apps/Aido-platform/apps/api/.env`(권한 600), migration 설정은 [전용 파일](#db-전환-api보다-먼저-적용)에 둔다. 값은 화면에 찍지 않는다. 편집기로 고치고 키 이름과 해시로 비교한다.

설정을 바꾼 뒤 `~/apps/deploy-state/last_deployed_sha`에 기록된 SHA로 [수동 배포](#수동-배포)한다. 새 슬롯이 정상이어야 전환한다. `docker restart`는 `env_file` 변경을 반영하지 않는다.

PR·stack 규칙은 [Git](../../../docs/conventions/git.md)에 있다. 검증 완료·merge 완료·이미지 발행·배포 health·실제 DB verify는 각각의 결과로 기록하며, 이 문서는 아직 수행하지 않은 작업을 완료로 표시하지 않는다.
