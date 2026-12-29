#!/usr/bin/env bash
# 운영 checkout 전과 실행 중에 같은 배포 잠금을 쓴다. git clean과 set -x는 .env와 토큰을 보호하기 위해 금지한다.
set -Eeuo pipefail

STATE_DIR="${STATE_DIR:-$HOME/apps/deploy-state}"
UPSTREAM_FILE="${UPSTREAM_FILE:-/etc/nginx/aido-api-upstream.inc}"
REGISTRY=ghcr.io/aiddoo/aido-platform
digest_pattern='^sha256:[0-9a-f]{64}$'
sha_pattern='^[0-9a-f]{40}$'
NGINX_PID_FILE="${NGINX_PID_FILE:-/run/nginx.pid}"
HEALTH_WAIT_S=90
NGINX_RELOAD_WAIT_S=15
# proxy_read_timeout(60초)보다 길게, 종료 대기는 compose stop_grace_period와 같게 둔다.
NGINX_DRAIN_WAIT_S=70
STOP_WAIT_S=120
draining_workers=""

log() { printf '\n[deploy] %s\n' "$*"; }
fail() {
  printf '\n[deploy][ERROR] %s\n' "$*" >&2
  exit 1
}
compose() { docker compose --env-file apps/api/.env -f docker-compose.prod.yml "$@"; }
is_private_file() { [[ -f "$1" && ! -L "$1" && "$(stat -c '%a' "$1")" =~ ^[46]00$ ]]; }
write_state() {
  printf '%s\n' "$2" > "$1.new"
  mv "$1.new" "$1"
}

image_id() {
  local properties id platform references
  properties="$(docker image inspect -f '{{.ID}}|{{.Os}}/{{.Architecture}}|{{join .RepoDigests " "}}' "$1")" || return 1
  IFS='|' read -r id platform references <<< "$properties"
  [[ "$id" =~ $digest_pattern && "$platform" == linux/arm64 && " $references " == *" $1 "* ]] || return 1
  printf '%s' "$id"
}

pull_missing() (
  for ref in "$api_image" "$migrate_image"; do
    if ! image_id "$ref" >/dev/null 2>&1; then
      set -- "$@" "$ref"
    fi
  done
  (($# > 0)) || exit 0
  [[ -n "$token" ]] || fail "GHCR 읽기 토큰이 없다"
  DOCKER_CONFIG="$(mktemp -d)"
  export DOCKER_CONFIG
  trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
  printf '%s' "$token" | docker login ghcr.io -u x-access-token --password-stdin >/dev/null 2>&1 \
    || fail "GHCR 로그인 실패"
  for ref in "$@"; do
    docker image pull --platform linux/arm64 "$ref"
  done
)

run_migration() (
  container="$(compose ps --quiet migrate)"
  [[ -z "$container" ]] || fail "이미 실행 중인 migration이 있다"
  compose --env-file apps/api/.env.migrate create --no-build --pull never --force-recreate migrate
  container="$(compose ps --all --quiet --no-trunc migrate)"
  [[ -n "$container" && "$container" != *$'\n'* ]] || fail "migration 컨테이너를 하나로 식별하지 못했다"
  trap 'docker rm "$container" >/dev/null 2>&1 || true' EXIT
  identity="$(docker inspect -f '{{.Config.Image}}|{{.Image}}' "$container")"
  [[ "$identity" == "$migrate_image|$migrate_image_id" ]] || fail "migration 이미지가 다르다"
  log "migrate"
  docker start --attach "$container"
  [[ "$(docker inspect -f '{{.State.Status}}|{{.State.ExitCode}}' "$container")" == 'exited|0' ]] \
    || fail "migration이 정상 종료되지 않았다"
)

nginx_workers() { pgrep -P "$(cat "$NGINX_PID_FILE")" | sort; }
reload_nginx() {
  local before current waited started
  before="$(nginx_workers)" || return 1
  sudo nginx -t -q && sudo systemctl reload nginx || return 1
  for ((waited = 0; waited < NGINX_RELOAD_WAIT_S; waited++)); do
    current="$(nginx_workers)" || return 1
    started="$(comm -13 <(printf '%s\n' "$before") <(printf '%s\n' "$current"))" || return 1
    if [[ -n "$started" ]]; then
      draining_workers="$before"
      return 0
    fi
    sleep 1
  done
  return 1
}

wait_nginx_drain() {
  local waited current remaining
  for ((waited = 0; waited < NGINX_DRAIN_WAIT_S; waited++)); do
    current="$(nginx_workers)" || return 1
    remaining="$(comm -12 <(printf '%s\n' "$draining_workers") <(printf '%s\n' "$current"))" || return 1
    [[ -n "$remaining" ]] || return 0
    sleep 1
  done
  return 1
}

point_nginx_at() {
  printf 'server 127.0.0.1:%s;\n' "$1" | sudo tee "$UPSTREAM_FILE.new" >/dev/null \
    && sudo mv "$UPSTREAM_FILE.new" "$UPSTREAM_FILE" \
    && reload_nginx
}

select_slots() {
  live_port="$1"
  case "$live_port" in
    8080) live=blue next=green next_port=8081 ;;
    8081) live=green next=blue next_port=8080 ;;
    *) fail "$UPSTREAM_FILE 에서 단일 슬롯(8080·8081)을 읽지 못했다" ;;
  esac
}

upstream_port() { grep -oE '127\.0\.0\.1:[0-9]+' "$UPSTREAM_FILE" | cut -d: -f2; }

# 재시작 중인 서비스도 확인한다. 이전 단일 서비스는 호스트 포트로 찾는다.
container_on() {
  local service_id bound_id
  service_id="$(compose ps --all --quiet --no-trunc "api-$1")" || return 1
  bound_id="$(docker ps --no-trunc --format '{{.ID}} {{.Ports}}' \
    | awk -v bind="127.0.0.1:$2->" 'index($0, bind) { print $1 }')" || return 1
  [[ "$service_id" != *$'\n'* && "$bound_id" != *$'\n'* ]] || return 1
  [[ -z "$service_id" || -z "$bound_id" || "$bound_id" == "$service_id" ]] || return 1
  [[ "${3:-}" != running || -n "$bound_id" ]] || return 1
  printf '%s' "${bound_id:-$service_id}"
}

# .Config.Env 전체에는 자격 증명이 있다. 역할을 결정하는 두 값만 읽는다.
inspect_slot() {
  local properties
  slot_id="$(container_on "$@")" || fail "$1 컨테이너를 하나로 식별하지 못했다"
  slot_image="" slot_image_id="" slot_role=empty slot_contract=0 slot_enabled=""
  [[ -n "$slot_id" ]] || return 0
  properties="$(docker inspect -f '{{.Config.Image}}|{{.Image}}|{{with index .Config.Labels "kr.aido.worker-contract"}}{{.}}{{else}}0{{end}}|{{range .Config.Env}}{{if eq . "JOB_WORKER_HANDOFF=true"}}handoff{{else if eq . "JOB_WORKER_HANDOFF=false"}}worker{{end}}{{end}}|{{range .Config.Env}}{{if eq . "JOB_WORKER_ENABLED=true"}}enabled{{end}}{{end}}' "$slot_id")" \
    || fail "$1 컨테이너를 조회하지 못했다"
  IFS='|' read -r slot_image slot_image_id slot_contract slot_role slot_enabled <<< "$properties" \
    || fail "$1 컨테이너 정보를 읽지 못했다"
  case "$slot_image" in
    "$REGISTRY-api:"*) [[ "${slot_image#*:}" =~ $sha_pattern ]] || fail "$1의 SHA 태그가 잘못됐다" ;;
    "$REGISTRY-api@"*) [[ "${slot_image#*@}" =~ $digest_pattern ]] || fail "$1의 digest가 잘못됐다" ;;
    *) fail "$1 슬롯에 다른 이미지가 있다" ;;
  esac
  [[ "$slot_image_id" =~ $digest_pattern ]] || fail "$1의 이미지 ID를 확인할 수 없다"
  if [[ -n "$api_image_id" && "$slot_image" == "$api_image" && "$slot_image_id" != "$api_image_id" ]]; then
    fail "$1의 digest와 실제 이미지 ID가 다르다"
  fi
  if [[ "$slot_contract" == 0 ]]; then
    slot_role=legacy
  else
    [[ "$slot_contract" =~ ^[1-9][0-9]{0,5}$ && "$slot_enabled" == enabled && "$slot_role" =~ ^(worker|handoff)$ ]] \
      || fail "$1 워커 설정을 확인할 수 없다"
  fi
  ((slot_contract <= AIDO_WORKER_CONTRACT)) || fail "$1의 작업 계약이 배포 대상보다 높다"
  if [[ "$slot_role" != handoff ]] && ((slot_contract < minimum_contract)); then
    fail "$1에 허용된 버전보다 낮은 워커가 있다. 소비를 중지하고 배포 상태를 확인한다"
  fi
}

matches_target() {
  [[ "$slot_image_id" == "$api_image_id" && "$slot_contract" == "$AIDO_WORKER_CONTRACT" &&
     ( "$slot_image" == "$api_image" || "$slot_image" == "$REGISTRY-api:$DEPLOY_SHA" ) ]]
}

healthy() {
  local status
  status="$(curl -fsS -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$1/health")" || return 1
  [[ "$status" == 200 ]]
}

remove_idle() {
  inspect_slot "$next" "$next_port"
  [[ "$slot_id" == "$1" ]] || fail "$next 컨테이너가 바뀌어 종료하지 않는다"
  if [[ -n "$slot_id" ]]; then
    log "$next 종료 ($slot_role)"
    docker stop -t "$STOP_WAIT_S" "$slot_id" >/dev/null
    docker rm "$slot_id" >/dev/null
  fi
  inspect_slot "$next" "$next_port"
  [[ -z "$slot_id" ]] || fail "$next 슬롯의 이전 프로세스가 남아 있다"
}

start_idle() {
  local handoff=false
  [[ "$1" != handoff ]] || handoff=true
  AIDO_DEPLOY_HANDOFF="$handoff" compose create --no-build --pull never "api-$next"
  inspect_slot "$next" "$next_port"
  if [[ "$slot_image" != "$api_image" || "$slot_role" != "$1" ]] || ! matches_target; then
    fail "$next 이미지 또는 워커 설정이 달라 실행하지 않는다"
  fi
  log "$next 기동 ($1)"
  if ! AIDO_DEPLOY_HANDOFF="$handoff" compose up -d --no-deps --no-recreate --pull never --wait \
      --wait-timeout "$HEALTH_WAIT_S" "api-$next" || ! healthy "$next_port"; then
    compose rm -sf "api-$next" >/dev/null || true
    fail "$next 기동 실패. $live 슬롯을 유지한다. 전환 중이면 워커가 없으므로 즉시 다시 배포한다"
  fi
}

# 조건식에서는 errexit가 꺼진다. 검사 오류를 직접 전파하고 inspect_slot의 exit를 이 서브셸에 가둔다.
slot_is_serving() (
  local name="$1" port="$2" expected_id="$3" target_role="${4:-}" configured_port
  configured_port="$(upstream_port)" || exit 1
  [[ "$configured_port" == "$port" ]] || exit 1
  inspect_slot "$name" "$port" running || exit 1
  [[ "$slot_id" == "$expected_id" ]] || exit 1
  if [[ -n "$target_role" ]]; then
    [[ "$slot_role" == "$target_role" ]] && matches_target || exit 1
  fi
  healthy "$port"
)

restore_healthy_slot() {
  local name="$1" port="$2"
  inspect_slot "$name" "$port" running
  if (( $# == 3 )) && [[ "$slot_id" != "$3" ]]; then
    fail "전환 전의 $name 컨테이너가 바뀌어 복구하지 않는다. 두 슬롯을 유지한다"
  fi
  if [[ -z "$slot_id" ]] || ((slot_contract < minimum_contract)) || ! healthy "$port"; then
    fail "복구할 수 있는 응답 슬롯이 없다. 컨테이너를 유지한다"
  fi
  if ! point_nginx_at "$port" || ! slot_is_serving "$name" "$port" "$slot_id"; then
    fail "Nginx 복구를 확인하지 못했다. 두 슬롯을 유지한다"
  fi
  fail "Nginx를 정상 슬롯($name)으로 되돌렸다. 두 슬롯을 유지하므로 다시 배포한다"
}

ensure_upstream() {
  local idle_id
  if [[ -n "$live_id" ]]; then
    slot_is_serving "$live" "$live_port" "$live_id" || restore_healthy_slot "$next" "$next_port"
    return
  fi
  # 양쪽이 모두 비어 있으면 최초 배포를 진행한다.
  idle_id="$(container_on "$next" "$next_port")" || fail "$next 슬롯을 확인하지 못했다"
  if [[ -n "$idle_id" ]]; then
    restore_healthy_slot "$next" "$next_port"
  fi
}

switch_traffic() {
  local role="$1" candidate_id="$2"
  inspect_slot "$next" "$next_port" running
  if [[ "$slot_id" != "$candidate_id" || "$slot_role" != "$role" ]] || ! matches_target || ! healthy "$next_port"; then
    fail "$next 이미지, 워커 설정 또는 응답을 확인하지 못했다. 기존 슬롯을 유지한다"
  fi
  log "Nginx $live → $next"
  if ! point_nginx_at "$next_port" || ! slot_is_serving "$next" "$next_port" "$candidate_id" "$role" \
      || ! wait_nginx_drain || ! slot_is_serving "$next" "$next_port" "$candidate_id" "$role"; then
    restore_healthy_slot "$live" "$live_port" "$live_id"
  fi
  select_slots "$next_port"
  remove_idle "$live_id"
  live_id="$candidate_id"
}

record_worker_contract() {
  # 워커 기동 직후 복구할 때도 새 작업을 읽지 못하는 슬롯으로 돌아가지 않는다.
  write_state "$contract_file" "$AIDO_WORKER_CONTRACT"
  minimum_contract="$AIDO_WORKER_CONTRACT"
}

prune_old_images() {
  local repository tag digest ref
  docker images --no-trunc --digests --filter "reference=$REGISTRY-*" --format '{{.Repository}} {{.Tag}} {{.Digest}}' |
    while read -r repository tag digest; do
      [[ "$repository" == "$REGISTRY-api" || "$repository" == "$REGISTRY-migrate" ]] || continue
      [[ "$tag" != "$last" && "$tag" != "$DEPLOY_SHA" ]] || continue
      [[ "$digest" != "$API_DIGEST" && "$digest" != "$MIGRATE_DIGEST" && " $previous_release " != *" $digest "* ]] || continue
      if [[ "$tag" =~ $sha_pattern ]]; then
        ref="$repository:$tag"
      elif [[ "$tag" == '<none>' && "$digest" =~ $digest_pattern ]]; then
        ref="$repository@$digest"
      else
        continue
      fi
      docker image rm "$ref" >/dev/null 2>&1 || true
    done
}

(($# == 0)) || fail "배포 인자는 workflow에서만 받는다"
[[ "${DEPLOY_SHA:-}" =~ $sha_pattern && "${DEPLOY_TOOLS_SHA:-}" =~ $sha_pattern ]] || fail "배포 SHA가 잘못됐다"
[[ "${API_DIGEST:-}" =~ $digest_pattern && "${MIGRATE_DIGEST:-}" =~ $digest_pattern ]] || fail "이미지 digest가 잘못됐다"
api_image="$REGISTRY-api@$API_DIGEST"
api_image_id=""
migrate_image="$REGISTRY-migrate@$MIGRATE_DIGEST"
token="${GHCR_TOKEN:-}"
unset GHCR_TOKEN DATABASE_URL PGBOSS_DATABASE_URL JOB_SCHEMA PGOPTIONS NODE_EXTRA_CA_CERTS
cd "$(dirname "$0")/.."
mkdir -p "$STATE_DIR"
if [[ "${DEPLOY_LOCK_HELD:-0}" != 1 ]]; then
  exec 9>"$STATE_DIR/deploy.lock"
  flock -n 9 || fail "다른 배포가 진행 중이다"
fi
is_private_file apps/api/.env || fail "apps/api/.env가 없거나 권한이 600이 아니다"
is_private_file apps/api/.env.migrate || fail "apps/api/.env.migrate가 없거나 권한이 600이 아니다"
[[ "$(git rev-parse HEAD)" == "$DEPLOY_TOOLS_SHA" ]] || fail "배포 도구의 커밋이 다르다"
git merge-base --is-ancestor "$DEPLOY_SHA" "$DEPLOY_TOOLS_SHA" || fail "대상이 main 이력에 없다"

# shellcheck source=scripts/ops/worker-contract.sh
source scripts/ops/worker-contract.sh
last=""
if [[ -f "$STATE_DIR/last_deployed_sha" ]]; then
  last="$(cat "$STATE_DIR/last_deployed_sha")"
  [[ "$last" =~ $sha_pattern ]] || fail "마지막 배포 SHA를 확인할 수 없다"
  if [[ "${FORCE_DEPLOY:-0}" != 1 ]]; then
    git merge-base --is-ancestor "$last" "$DEPLOY_SHA" \
      || fail "마지막 배포($last)보다 오래된 커밋이다. 롤백이면 FORCE_DEPLOY=1"
  fi
fi

# 두 파일을 합치기 전에 소유자 주소가 없어 API 계정으로 대체되는 경우를 차단한다.
docker compose --env-file apps/api/.env.migrate -f docker-compose.prod.yml config --quiet migrate 2>/dev/null \
  || fail "migration 전용 설정에 소유자 DATABASE_URL이 필요하다"
for service in api-blue api-green; do
  configured_image="$(compose config --images "$service")"
  [[ "$configured_image" == "$api_image" ]] || fail "$service 이미지가 다르다"
done

# 이전 실행이 설정 파일 교체와 reload 사이에 끊겼어도 레지스트리 없이 응답을 복구한다.
configured_port="$(upstream_port)" || fail "Nginx 응답 슬롯을 읽지 못했다"
select_slots "$configured_port"
live_id="$(container_on "$live" "$live_port")" || restore_healthy_slot "$next" "$next_port"
ensure_upstream
if ! reload_nginx || ! wait_nginx_drain; then
  fail "기존 Nginx 요청의 종료를 확인할 수 없다. 두 슬롯을 유지한다"
fi
ensure_upstream

pull_missing
unset token
api_image_id="$(image_id "$api_image")" || fail "API digest의 ARM64 이미지를 확인하지 못했다"
migrate_image_id="$(image_id "$migrate_image")" || fail "migration digest의 ARM64 이미지를 확인하지 못했다"
[[ "$api_image_id" != "$migrate_image_id" ]] || fail "API와 migration 이미지 ID가 같다"

ensure_upstream
inspect_slot "$live" "$live_port"
[[ "$slot_id" == "$live_id" ]] || fail "이미지를 준비하는 동안 응답 컨테이너가 바뀌었다"
live_role="$slot_role" live_contract="$slot_contract"
live_matches=false
if matches_target; then
  live_matches=true
fi
inspect_slot "$next" "$next_port"
if [[ "$live_role" == handoff && "$slot_role" == worker && "$slot_contract" == "$live_contract" ]] \
    && healthy "$next_port" && ! matches_target; then
  fail "다른 버전의 워커가 전환 중이다. 먼저 해당 버전($slot_image)의 배포를 마친다"
fi
run_migration
ensure_upstream

# 전환 뒤 재실행하면 이미 가동 중인 새 워커를 그대로 사용한다.
if [[ "$live_role" == handoff && "$slot_role" == worker ]] && matches_target && healthy "$next_port"; then
  record_worker_contract
  switch_traffic worker "$slot_id"
elif [[ "$live_role" == worker && "$live_matches" == true && "$slot_role" == handoff ]]; then
  remove_idle "$slot_id"
else
  remove_idle "$slot_id"
  if [[ "$live_role" == legacy ]] || [[ "$live_role" == worker && "$live_contract" != "$AIDO_WORKER_CONTRACT" ]]; then
    start_idle handoff
    switch_traffic handoff "$slot_id"
  fi
  record_worker_contract
  start_idle worker
  switch_traffic worker "$slot_id"
fi

slot_is_serving "$live" "$live_port" "$live_id" worker || fail "최종 응답 슬롯과 워커를 확인하지 못했다"
previous_release="$(tail -n 1 "$STATE_DIR/history.log" 2>/dev/null || true)"
write_state "$STATE_DIR/last_deployed_sha" "$DEPLOY_SHA"
printf '%s %s deployed %s %s %s\n' "$(date -Is)" "$DEPLOY_SHA" "$live" "$API_DIGEST" "$MIGRATE_DIGEST" >>"$STATE_DIR/history.log"
if [[ "$last" != "$DEPLOY_SHA" ]]; then
  prune_old_images || true
fi
log "배포 완료: ${DEPLOY_SHA:0:9} ($live)"
