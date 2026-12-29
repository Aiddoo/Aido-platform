# 캐시·잠금·확장

캐시·잠금·dedup·프로세스 안 저장소를 만들 때, 인스턴스·DB를 늘릴 때 읽는다. 풀 설정은 [영속성](architecture/persistence.md#풀-설정), 큐 정의·재시도는 [작업과 이벤트](architecture/jobs-and-events.md#큐-정의)에 있다.

## 운영 구성

- 운영은 서버 한 대(EC2 2 vCPU·RAM 1.8GB)의 API 컨테이너 하나(512MB, 힙 384MiB)와 RDS `db.t4g.micro` 하나다. 한 프로세스가 HTTP·worker·정기 작업을 모두 돌린다.
- 기본 프로세스는 앱 풀 10개와 pg-boss 풀 3개, 배포 중 두 슬롯은 최대 26개를 쓴다. [작업 등록 신호](#작업-등록-신호)를 켜면 worker 프로세스마다 전용 연결 하나를 더한다.
- worker 슬롯(`defineQueue`의 `worker.localConcurrency`를 `work` 호출마다 더한 값)은 50개로 앱 풀 10보다 크다(DLQ 4개, 거래성 푸시·AI 지금 받기·시간대 재시도 worker 포함). handler의 DB 작업은 HTTP와 같은 앱 풀을 나눠 쓰고, pg-boss 풀 3은 작업 꺼내기·완료 표시·유지보수에 쓴다. 몰리면 handler가 연결을 기다리다 `DATABASE_POOL_CONNECTION_TIMEOUT_MS`(5초)에 실패해 재시도되고 HTTP는 503이 된다. 작업 슬롯 합계로 풀 크기를 정하지 않는다.
- 앱 풀 대기는 [runtime-stats](../src/platform/observability/runtime-stats.ts)가 60초마다 재고 30초 넘게 이어지면 `runtime.pool.waiting.sustained` 경보다. 상세 상태에서 앱 풀은 `runtime.pool`, 작업 전용 풀은 `queues.pool`의 `waitingCount`로 나눠 본다. 풀을 열지 않았거나 수집을 지원하지 않으면 `null`이다. 표본 사이에 5초 획득 제한이 먼저 끝날 수 있으므로 연결 오류와 HTTP 지연도 함께 본다.
- 풀 증설 전에는 RDS 메모리·쿼리 지연·잠금 대기를 함께 본다. 긴 트랜잭션과 반복 조회부터 줄인다.
- `CACHE_TYPE=memory`이고 운영 env에 `REDIS_URL`을 두지 않는다. 프로세스가 상시 둘 이상이 될 때 아래 체크리스트대로 켠다.
- 실제 연결 수는 `SELECT application_name, state, count(*) FROM pg_stat_activity WHERE backend_type = 'client backend' GROUP BY 1, 2`로 본다(`aido-api`·`aido-pg-boss`).

시간대별 알림은 한 번에 최대 세 그룹을 처리한다. 실패한 그룹만 `notification.timezone-reminder-retry.v1`에 넣고 완료 시각도 같은 트랜잭션에서 기록한다. 재시도 워커 하나가 최대 다섯 건씩 꺼내 순서대로 처리한다. 원래 시각부터 15분을 넘으면 보내지 않는다. 매분 실행하는 스케줄은 기존 하나다.

## 연결 예산

1. 운영의 `SHOW max_connections`, `SHOW superuser_reserved_connections`, `SELECT rolconnlimit FROM pg_roles WHERE rolname = current_user`로 배포 대상의 두 한도를 확인한다. 앱 역할 한도는 60개, DB 전체는 79개 중 관리자 예약 3개다. 역할별 한도가 먼저 찰 수 있다.
2. 각 프로세스의 `DATABASE_POOL_MAX`와 `JOB_POOL_MAX`, 전용 수신 연결을 더한다. 구·신 슬롯이 겹치는 구간에 같은 역할을 쓰는 작업까지 합산한다. 현재 설정으로 5개 프로세스를 동시에 열면 최대 65개가 필요하다.
3. 다른 역할·마이그레이션·점검·장애 대응 연결까지 더해 전체 한도를 확인한다. 여유가 없으면 인스턴스 수를 늘리기 전에 풀과 배치 동시성을 다시 정한다.
4. DB 대기와 HTTP 지연이 같이 늘면 느린 쿼리·잠금을 먼저 확인한다. 큐만 밀리면 공급자 제한과 실패·재시도를 본다. 작업을 지우지 않고 낮춘 동시성을 복구한 뒤 누락과 중복을 확인한다.

## 대기 작업 읽기

[pg-boss가 집계한 큐 통계](https://pgboss.io/api/queues)를 한 번에 읽는다. 새 타이머나 작업 테이블 집계는 추가하지 않는다. 운영의 공개 상태 확인은 준비 상태를 결정하는 DB만 검사한다. 큐와 런타임 수치는 개발 환경의 상세 응답에서 본다. 운영은 pg-boss의 경보와 DB 연결 수를 함께 확인한다.

- `jobs.queue.backlogged` 경보의 `waiting` 합계에는 실행 가능(`ready`), 예약 시각 전(`deferred`), 선행 작업 대기(`blocked`)가 모두 들어간다.
- 예약 작업만 늘었다면 동시성을 올리지 않는다. `ready`와 `oldestAgeSeconds`가 함께 증가하면 worker 오류와 두 풀의 대기를 확인한다. 가장 오래 기다린 실행 가능 작업의 대기 시간은 집계 전이거나 대상이 없으면 `null`이다.

## 작업 등록 신호

기본값은 폴링이다. [pg-boss의 LISTEN/NOTIFY](https://pgboss.io/api/constructor#uselistennotify)는 대기 중인 알림과 푸시 발송 worker를 커밋 뒤에 깨운다. 작업은 기존 큐에 저장하고 메시지 내용은 신호에 넣지 않는다.

1. 세션이 고정되는 PostgreSQL에서만 쓴다. 트랜잭션 풀링 환경에서는 끈다. worker 프로세스마다 풀 밖에 연결 하나가 필요하다. 기본 풀 크기에서 최대 14개(앱 10 + 큐 3 + 수신 1), 두 슬롯이 겹치면 28개와 migration 연결을 확보한다.
2. 코드가 모든 슬롯에 배포된 뒤 개발 환경에서 먼저 `JOB_LISTEN_NOTIFY_ENABLED=true`로 맞춘다. API 전용 프로세스는 수신 연결을 열지 않는다. 큐 옵션을 함께 갱신하므로 발행·소비 프로세스 모두 같은 설정을 쓴다.
3. 알림과 푸시 큐만 신호를 쓴다. 수신 중에는 15초마다 누락을 확인하고 연결을 만들 수 없으면 원래 2초 주기로 조회한다. 가득 찬 묶음은 대기 없이 이어 간다. 예약과 재시도는 pg-boss가 맡는다.
4. 연결 수, 실행 대기 시간과 작업당 SQL 수를 비교한다. 발행이 잦으면 신호 하나가 여러 worker를 깨울 수 있다. 정체되면 설정을 원래대로 돌리고 재기동한다. 기존 큐의 신호 옵션도 꺼진다.

## 캐시

설정 한 줄(`CACHE_TYPE`)로 in-memory → Redis·Valkey로 바뀐다.

| 층              | 형태                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 범용 저장소     | [CacheStorePort](../src/platform/cache/cache-store.port.ts)(`get(key, schema)`·`set(key, value, ttlMs)`·`del`·`mget`·`wrap`) |
| slice 의미 캐시 | `DailyCompletionCachePort` 등. 키·TTL·무효화 규칙은 `<noun>.keyspace.ts`가 가진다                                            |

- UseCase는 의미 Port만 안다. Redis key·TTL·sentinel·패턴은 keyspace가 소유하고 운영 key와 TTL을 바꾸지 않는다(`platform/cache/keyspace`의 계약 spec이 기존 키·TTL 호환을 검사한다).
- 어댑터: `InMemoryCacheStore`는 `lru-cache`(`CACHE_MAX_ITEMS`·TTL), `RedisCacheStore`는 ioredis(Valkey는 URL만 바꾼다).
- TTL은 밀리초 숫자(`ttlMs`)다. 생략하면 `CACHE_DEFAULT_TTL_MS`, 0이면 저장하지 않는다. `wrap`은 같은 key의 동시 미스에서 factory를 한 번만 부른다.
- 장애 계약은 fail-open이다: 읽기는 미스와 같고 쓰기는 던지지 않는다.
- 값은 읽을 때 Zod로 검증하고 다르면 미스다(배포 사이 값 모양이 달라도 안전). 직렬화는 JSON 하나이고 Temporal은 문자열로 저장한다.
- 여러 사람의 안 읽은 수는 `NotificationCachePort.invalidateUnreadCounts`로 비운다. 버전별 값 키는 달라도 세대는 수신자당 하나다. 메모리는 LRU에서 즉시 처리한다. Redis·Valkey는 최대 수신자 500명씩 세대별 `SET PX`와 값 전체의 `DEL`을 [한 트랜잭션](https://redis.io/docs/latest/develop/using-commands/transactions/)으로 보낸다. 단일 노드 기준이며 Redis Cluster로 옮기면 서로 다른 슬롯의 다중 키 연산을 어댑터에서 나눠야 한다.
- 범용 `wrap`은 미스 뒤 factory 값을 그대로 저장한다. 쓰기의 커밋 뒤 무효화보다 늦게 끝난 읽기가 커밋 전 값을 다시 저장해 TTL 동안 남길 수 있으므로, 그러면 안 되는 캐시는 세대를 쓴다. 일간 완료·친구 화면 할 일은 세대를 키에 넣고, 권한(`subscription:status:v2`)·프로필(`auth:user-profile`)·설정(`user-settings:preference`)·세션(`auth:session`)·미읽음 수(2분)·푸시 토큰·카테고리 목록·친구 수(5분)·콕과 응원 수(1분)는 키를 두고 [GenerationGuardedCache](../src/platform/cache/generation-guarded-cache.ts)로 factory 전에 읽은 세대가 그대로일 때만 저장한다. 세대 키는 값 키 옆의 `*-generation` 키다. 같은 세대에서 난 동시 미스는 factory를 한 번만 부르고, 무효화 뒤에 온 미스는 그 전 factory를 기다리지 않는다. 세션 회전은 세대를 두고 값만 지워 갱신한 세션을 다시 캐시한다.
- 세대 무효화는 세대 키만 바꾼다. 이전 세대 값은 닿지 않고 짧은 값 TTL(친구 화면 1분·일간 완료 10분)에 사라지므로, 키를 패턴으로 훑어 지우는 기능을 두지 않는다.
- 캐시·dedup·throttler 저장소의 계약 suite([test/contracts/platform](../test/contracts/platform))를 in-memory(unit)와 Redis·Valkey 컨테이너([redis-adapters.integration-spec.ts](../test/integration/platform/redis/redis-adapters.integration-spec.ts))에서 같이 돌린다.
- slice 캐시 어댑터는 `CacheStorePort`만 받는다(사례: [daily-completion.cache.ts](../src/modules/insights/daily-completions/infrastructure/cache/daily-completion.cache.ts), weather `weather-report.cache.ts`). 다른 캐시 진입점을 만들지 않는다.
- 날씨 캐시(칸 리포트·latest·가용성·대기질·측정소, 격자 예보)도 `CACHE_TYPE=memory`면 프로세스 메모리에 있어 배포마다 사라진다. 배포 뒤 활성 칸마다 WeatherKit 호출이 약 2번(가용성·리포트) 다시 나가고, 6시간 latest 폴백도 함께 사라져 그 사이 WeatherKit 장애는 `WEATHER_1901`이 된다. 배포당 이 호출이 월 예산(`weather.weatherkit.monthly-budget.*` 경보)에 눈에 띄거나 폴백 손실이 문제가 되면, 인스턴스 수와 상관없이 같은 서버의 Valkey로 `CACHE_TYPE=redis`를 켠다([아래 체크리스트](#redisvalkey를-켤-때)). 지금은 바꾸지 않는다.
- memory 저장소는 모든 캐시가 항목 한도 하나(`CACHE_MAX_ITEMS`, 기본 10,000)를 LRU로 나눠 쓴다(dedup·throttler는 따로 둔다). 만료 항목은 읽히거나 밀려날 때만 빠지므로 쓴 키가 한도를 넘은 뒤로는 늘 가득 차 있고 새 키가 가장 오래 안 읽은 키를 밀어낸다. 키를 가장 많이 만드는 것은 활성 사용자 수에 비례하는 사용자 키(30초마다 다시 채우는 세션, 프로필·권한·설정·카테고리·팔로우·일간 완료 범위, 24시간 남는 일간 완료·친구 화면 세대, UTC 하루 끝까지 남는 반복 할 일 확인 기록, `GenerationGuardedCache`의 `*-generation` 키)와 활성 칸·격자 수에 비례하는 날씨 키(칸마다 리포트·latest·대기질·가용성, 격자마다 날짜별 예보·일출입)다. `*-generation` 키는 무효화할 때만 쓰므로 세대 TTL 동안 쓰기를 한 사용자마다 세대 캐시 하나에 많아야 하나다(미읽음 수는 범위가 여럿이어도 하나). 사용자 키는 대부분 1KB 안이고 날씨 리포트는 칸마다 수십 KB라 한도를 다 채워도 수십 MB로 추정한다(운영 측정 전). 그래서 크기(`maxSize`)가 아니라 개수로만 자르고 힙은 런타임 경보로 본다. 아침·저녁 묶음 발송은 수신자마다 토큰 키를 쓰지 않고 캐시를 읽기만 해 사용자 키를 밀어내지 않는다. 적중·미스·키 수는 런타임 표본(`/health` 상세, 60초마다 `observability.runtime-stats.cache.sampled` 로그)에서 본다. 키 수가 한도에 붙고 적중률이 떨어지면 한도를 올리거나 Redis로 바꾼다.

## Redis로 바뀌는 것

`CACHE_TYPE=redis`와 `REDIS_URL`을 주면 같은 Redis 클라이언트(`REDIS_COMMAND_CLIENT`)를 다음이 함께 쓴다. redis를 고르고 주소가 없으면 시작을 거부한다.

| capability                 | memory일 때                                            | redis일 때              | Redis 장애 때                       |
| -------------------------- | ------------------------------------------------------ | ----------------------- | ----------------------------------- |
| 캐시(`CacheStorePort`)     | `InMemoryCacheStore`                                   | `RedisCacheStore`       | 미스로 본다(DB에서 읽는다)          |
| dedup(`DedupProviderPort`) | 프로세스 메모리                                        | `RedisDedupAdapter`     | 통과시킨다(DB 유니크가 마지막 방어) |
| throttler storage          | Nest 기본 메모리                                       | `RedisThrottlerStorage` | 요청을 허용한다                     |
| 푸시 rate limit            | `PUSH_RATE_LIMIT_BACKEND`로 따로 고른다(기본 postgres) |                         |                                     |

- 명령은 기다리지 않고 바로 실패한다(오프라인 큐 끔, 명령 타임아웃, 재시도 1회). 오류 로그는 30초에 한 번으로 줄여 남긴다. 기동은 Redis 연결을 기다리지 않고 `/health`도 Redis에 의존하지 않는다.
- 잠금은 Redis·프로세스 메모리에 두지 않는다. `MutationLockPort`는 PostgreSQL advisory xact lock이라 프로세스 수·캐시 저장소와 상관없이 안전하다. 알림 중복 방지(팔로우·마일스톤)가 `acquire`로 기다리고, RevenueCat 웹훅은 `tryAcquire`로 기다리지 않고 경합이면 429로 돌려보낸다([결제](billing.md#웹훅-실패-응답)).

## 인스턴스를 2대 이상으로 늘릴 때

프로세스가 상시 둘 이상이면(같은 서버에서 API와 worker를 나누는 것 포함) 아래를 함께 한다.

- [ ] `CACHE_TYPE=redis` + `REDIS_URL`. 안 하면 worker가 지운 캐시를 API가 TTL까지 모른다(권한 10분, 세션 30초)
- [ ] API 프로세스는 `JOB_WORKER_ENABLED=false`, worker를 켠 프로세스는 반드시 하나 이상. [연결 예산](#연결-예산)과 역할별 준비 상태·종료·인계 절차를 확인한다
- [ ] pg-boss는 그대로다(작업 꺼내기는 `SKIP LOCKED`, 정기 작업 발행은 DB가 회차마다 하나로 조정). 푸시 rate limit은 기본이 Postgres다
- [ ] Expo 초당 발송 한도(`EXPO_PUSH_CHANNEL_CONFIG.messagesPerSecond` 500)는 프로세스별이다. 푸시를 보내는 프로세스가 둘 이상이면 그 수로 나눈다
- [ ] 커밋 뒤 캐시 정리(after-commit 구독)는 커밋한 프로세스 안에서 돈다. 캐시가 Redis면 모든 프로세스가 같이 본다
- [ ] AI 지출 스냅샷은 프로세스 메모리다. 그 프로세스가 다음 AI 호출을 끝낼 때 DB 누적값으로 맞춰지므로, 호출이 드문 프로세스는 그만큼 늦게 안다
- [ ] 경보 중복 제거와 회로 상태는 프로세스별이다. 같은 장애가 프로세스 수만큼 경보될 수 있다
- [ ] 말로 계획 결과 재생은 프로세스 메모리에 둔다(사용자 음성 내용). 재시도가 다른 프로세스로 가면 AI를 한 번 더 부른다

## Redis·Valkey를 켤 때

- [ ] 같은 서버의 컨테이너로 시작한다. `127.0.0.1`에만 열고 영속화는 끄고 `maxmemory`와 `allkeys-lru`를 둔다(캐시라 잃어도 된다)
- [ ] 같은 서버 안이므로 `REDIS_COMMAND_TIMEOUT_MS`를 수백 ms로 낮춘다. 응답이 없을 때 요청마다 기다리는 시간의 상한이다
- [ ] 장애를 사람이 알도록 `redis.connection.errored`가 이어질 때의 경보를 `platform` 경보 카탈로그에 더한다. 지금은 로그만 남는다
- [ ] 계약 suite([redis-adapters.integration-spec.ts](../test/integration/platform/redis/redis-adapters.integration-spec.ts))가 Redis·Valkey 컨테이너에서 통과하는지 본다

## 확장 단계

| 단계                              | 켜는 신호                                                                                             | 할 일                                                                      | 코드 영향                                                                                                                               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1. 같은 서버에서 API·worker 분리  | 작업이 몰린 시각에 `runtime.event-loop.delay.high`·`runtime.pool.waiting.sustained` 경보가 되풀이된다 | 위 두 체크리스트. worker 컨테이너를 compose에 더한다                       | 없음(설정)                                                                                                                              |
| 2. DB 수직 확장                   | `aido-rds-swap-high` 경보, 또는 여유 메모리가 급락하며 스왑이 함께 는다                               | 인스턴스를 한 단계 위로                                                    | 없음                                                                                                                                    |
| 3. 서버 2대 이상                  | CPU가 계속 높다, 서버 한 대 장애를 견딘다                                                             | ALB, 관리형 Redis·Valkey. ALB 유휴 시간보다 Node `keepAliveTimeout`을 길게 | 설정 + Expo 한도 상수                                                                                                                   |
| 4. 연결 풀러(RDS Proxy·PgBouncer) | 연결 수가 한도에 가깝다                                                                               | 트랜잭션 모드                                                              | advisory lock은 트랜잭션 단위, pg-boss LISTEN/NOTIFY는 이미 끔. 세션 시작 옵션은 전달되지 않으므로 타임아웃을 DB 역할 기본값으로 옮긴다 |
| 5. 읽기 복제본                    | 읽기가 primary를 누른다                                                                               | Drizzle `withReplicas(primary, [replica])`                                 | 지연을 허용한 Reader만 복제본. UoW·권한·할당량·쓰기 직후 읽기는 primary                                                                 |
| 6. 큐를 브로커로                  | 다른 서비스가 같은 이벤트를 구독한다                                                                  | `JobQueuePort` 어댑터 교체                                                 | 아래                                                                                                                                    |

큐를 바꿀 때 필요한 outbox·릴레이는 [작업과 이벤트](architecture/jobs-and-events.md#외부-메시지-큐로-바꿀-때)에 있다.

웹·어드민은 같은 slice 안 presentation 진입점과 같은 `@aido/api` 계약으로 넓힌다. 이미지 업로드가 필요해지면 저장소 포트(S3/R2 presigned)와 새 slice로 더한다.

## 메모리

- 프로세스 안 저장소(캐시·dedup·rate limit·요청 throttle·AI 예산 스냅샷·회로 레지스트리)는 모두 상한이 있어야 한다. `lru-cache`(`max`·`ttl`)로 두고, 키가 사용자·요청 수에 비례해 끝없이 커지는 `Map`이나 `setInterval` 청소기를 만들지 않는다. 사례: 시간대 자가치유·마지막 활동 기록 throttle, 메모리 푸시 rate limiter, 메모리 dedup.
- `setInterval`·`setTimeout`·`EventEmitter.on`·`monitorEventLoopDelay`는 `OnModuleInit`에서 만들고 `OnModuleDestroy`·`beforeApplicationShutdown`에서 해제한다.
- CLS 값·요청 객체를 클로저·모듈 상수에 붙잡아 두지 않는다. after-commit 작업은 UoW가 끝나면 비운다.
- 대상자는 `readRecipientPages`로 사용자 ID 순서대로 읽는다. 리마인더는 500명, AI 리포트와 제안은 50명씩 처리한다. 앞 묶음의 발송이나 작업 등록이 끝난 뒤 다음 묶음을 읽는다.
- 리포트 통계는 연결 하나에서 날짜·완료 시각, 직전 기간, 카테고리별 수, 카테고리 정보를 차례로 읽는다. 독립 조회는 읽기 전용 `REPEATABLE READ`로 시점을 맞추고 이미 열린 트랜잭션이 있으면 참여한다. AI 호출은 이 조회가 끝난 뒤에 한다.
- 리포트와 알림 대상 조회는 PostgreSQL의 시간대 이름 목록을 하루 동안 공유한다. DB에는 UTC나 지역 이름만 넘긴다. 고정 약어와 겹칠 수 있는 `CET` 등은 서버의 ICU로 지역 이름을 찾고 사용자 설정에는 저장한 이름을 유지한다. 지역 이름을 DB에서 쓸 수 없으면 리포트는 UTC 밀리초별로 받은 뒤 서버에서 환산한다. 이 경우 완료 시각이 다양할수록 전송량이 커진다. 리텐션 후보는 기존대로 UTC를 쓴다.
- 검증: `performance` 프로젝트의 소크 테스트(수동, 주요 경로 반복 호출·큐 처리 뒤 `global.gc()` 힙 증가), `app.close()` 뒤 남은 handle 0, 운영은 힙·RSS 추세 경보([관측](observability.md#지연포화도-신호)).
