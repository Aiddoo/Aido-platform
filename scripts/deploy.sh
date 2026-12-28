#!/usr/bin/env bash
# 운영 checkout 전과 실행 중에 같은 배포 잠금을 쓴다. git clean과 set -x는 .env와 토큰을 보호하기 위해 금지한다.
set -Eeuo pipefail

STATE_DIR="${STATE_DIR:-$HOME/apps/deploy-state}"
UPSTREAM_FILE="${UPSTREAM_FILE:-/etc/nginx/aido-api-upstream.inc}"
REGISTRY=ghcr.io/aiddoo/aido-platform
GHCR_USER="${GHCR_USER:-x-access-token}"
GHCR_TOKEN_FILE="${GHCR_TOKEN_FILE:-$STATE_DIR/ghcr-read-token}"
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

# 재시작 중인 서비스도 확인한다. 이전 단일 서비스는 호스트 포트로 찾는다.
container_on() {
  local service_id bound_id
  service_id="$(compose ps --all --quiet --no-trunc "api-$1")" || return 1
  bound_id="$(docker ps --no-trunc --format '{{.ID}} {{.Ports}}' \
    | awk -v bind="127.0.0.1:$2->" 'index($0, bind) { print $1 }')" || return 1
  [[ "$service_id" != *$'\n'* && "$bound_id" != *$'\n'* ]] || return 1
  [[ -z "$service_id" || -z "$bound_id" || "$bound_id" == "$service_id" ]] || return 1
  printf '%s' "${bound_id:-$service_id}"
}

# .Config.Env 전체에는 자격 증명이 있다. 역할을 결정하는 두 값만 읽는다.
inspect_slot() {
  local properties
  slot_id="$(container_on "$1" "$2")" || fail "$1 컨테이너를 하나로 식별하지 못했다"
  slot_image="" slot_role=empty slot_contract=0 slot_enabled=""
  [[ -n "$slot_id" ]] || return 0
  properties="$(docker inspect -f '{{.Config.Image}}|{{with index .Config.Labels "kr.aido.worker-contract"}}{{.}}{{else}}0{{end}}|{{range .Config.Env}}{{if eq . "JOB_WORKER_HANDOFF=true"}}handoff{{else if eq . "JOB_WORKER_HANDOFF=false"}}worker{{end}}{{end}}|{{range .Config.Env}}{{if eq . "JOB_WORKER_ENABLED=true"}}enabled{{end}}{{end}}' "$slot_id")"
  IFS='|' read -r slot_image slot_contract slot_role slot_enabled <<< "$properties"
  [[ "$slot_image" == "$REGISTRY-api:"* ]] || fail "$1 슬롯에 다른 이미지가 있다"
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

healthy() { curl -fsS -m 5 "http://127.0.0.1:$1/health" >/dev/null; }

remove_idle() {
  inspect_slot "$next" "$next_port"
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
  log "$next 기동 ($1)"
  if ! AIDO_DEPLOY_HANDOFF="$handoff" compose up -d --no-deps --pull never --wait \
      --wait-timeout "$HEALTH_WAIT_S" "api-$next" || ! healthy "$next_port"; then
    compose rm -sf "api-$next" >/dev/null || true
    fail "$next 기동 실패. $live 슬롯을 유지한다. 전환 중이면 워커가 없으므로 즉시 다시 배포한다"
  fi
  inspect_slot "$next" "$next_port"
  [[ "$slot_role" == "$1" && "$slot_image" == "$REGISTRY-api:$IMAGE_TAG" && "$slot_contract" == "$AIDO_WORKER_CONTRACT" ]] \
    || fail "$next 이미지 또는 워커 설정이 다르다. 기존 슬롯을 유지한다"
}

restore_healthy_slot() {
  local name="$1" port="$2"
  inspect_slot "$name" "$port"
  if [[ -z "$slot_id" ]] || ((slot_contract < minimum_contract)) || ! healthy "$port"; then
    fail "복구할 수 있는 응답 슬롯이 없다. 컨테이너를 유지한다"
  fi
  point_nginx_at "$port" || fail "Nginx 복구를 확인하지 못했다. 두 슬롯을 유지한다"
  fail "Nginx를 정상 슬롯($name)으로 되돌렸다. 두 슬롯을 유지하므로 다시 배포한다"
}

switch_traffic() {
  log "Nginx $live → $next"
  if ! point_nginx_at "$next_port"; then
    restore_healthy_slot "$live" "$live_port"
  fi
  if ! wait_nginx_drain; then
    healthy "$next_port" || restore_healthy_slot "$live" "$live_port"
    fail "Nginx의 이전 요청 종료를 확인하지 못했다. 두 슬롯을 유지한다"
  fi
  healthy "$next_port" || restore_healthy_slot "$live" "$live_port"
  select_slots "$next_port"
  remove_idle
}

(($# == 0)) || fail "배포할 SHA는 DEPLOY_SHA로 지정한다"
cd "$(dirname "$0")/.."
mkdir -p "$STATE_DIR"
if [[ "${DEPLOY_LOCK_HELD:-0}" != 1 ]]; then
  exec 9>"$STATE_DIR/deploy.lock"
  flock -n 9 || fail "다른 배포가 진행 중이다"
fi
is_private_file apps/api/.env || fail "apps/api/.env가 없거나 권한이 600이 아니다"
is_private_file apps/api/.env.migrate || fail "apps/api/.env.migrate가 없거나 권한이 600이 아니다"

# shellcheck source=scripts/ops/worker-contract.sh
source scripts/ops/worker-contract.sh
IMAGE_TAG="$(git rev-parse "${DEPLOY_SHA:-HEAD}^{commit}")"
export IMAGE_TAG
[[ "$(git rev-parse HEAD)" == "$IMAGE_TAG" ]] || fail "작업 tree가 $IMAGE_TAG 상태가 아니다"
last="$(cat "$STATE_DIR/last_deployed_sha" 2>/dev/null || true)"
if [[ "${FORCE_DEPLOY:-0}" != 1 && -n "$last" ]] && git cat-file -e "$last^{commit}" 2>/dev/null; then
  git merge-base --is-ancestor "$last" "$IMAGE_TAG" \
    || fail "마지막 배포($last)보다 오래된 커밋이다. 롤백이면 FORCE_DEPLOY=1"
fi

select_slots "$(grep -oE '127\.0\.0\.1:[0-9]+' "$UPSTREAM_FILE" 2>/dev/null | cut -d: -f2 || true)"
inspect_slot "$live" "$live_port"
live_role="$slot_role" previous_image="$slot_image" live_contract="$slot_contract"
inspect_slot "$next" "$next_port"
if [[ "$live_role" == empty && "$slot_role" != empty ]]; then
  restore_healthy_slot "$next" "$next_port"
fi
if [[ "$live_role" != empty ]]; then
  healthy "$live_port" || restore_healthy_slot "$next" "$next_port"
fi
if ! reload_nginx || ! wait_nginx_drain; then
  fail "기존 Nginx 요청의 종료를 확인할 수 없다. 두 슬롯을 유지한다"
fi

if ! docker image inspect "$REGISTRY-api:$IMAGE_TAG" "$REGISTRY-migrate:$IMAGE_TAG" >/dev/null 2>&1; then
  token="${GHCR_TOKEN:-}"
  if [[ -z "$token" ]] && is_private_file "$GHCR_TOKEN_FILE"; then
    token="$(tr -d '[:space:]' <"$GHCR_TOKEN_FILE")"
  fi
  [[ -n "$token" ]] || fail "GHCR 토큰이 없다: GHCR_TOKEN 또는 $GHCR_TOKEN_FILE(600)"
  trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
  printf '%s' "$token" | docker login ghcr.io -u "$GHCR_USER" --password-stdin >/dev/null 2>&1 \
    || fail "GHCR 로그인 실패"
  compose pull -q migrate "api-$next"
  docker logout ghcr.io >/dev/null 2>&1 || true
fi

# migrate가 실패하면 여기서 끝나고 살아 있는 API는 그대로다
log "migrate"
compose run --rm --pull never migrate

# 전환 뒤 재실행하면 이미 가동 중인 새 워커를 그대로 사용한다.
if [[ "$live_role" == handoff && "$slot_role" == worker && "$slot_image" == "$REGISTRY-api:$IMAGE_TAG" \
    && "$slot_contract" == "$AIDO_WORKER_CONTRACT" ]] && healthy "$next_port"; then
  write_state "$contract_file" "$AIDO_WORKER_CONTRACT"
  switch_traffic
elif [[ "$live_role" == worker && "$live_contract" == "$AIDO_WORKER_CONTRACT" \
    && "$previous_image" == "$REGISTRY-api:$IMAGE_TAG" && "$slot_role" == handoff ]]; then
  remove_idle
else
  if [[ "$live_role" == handoff && "$slot_role" == worker && "$slot_contract" == "$live_contract" ]] \
      && healthy "$next_port"; then
    fail "다른 버전의 워커가 전환 중이다. 먼저 해당 버전($slot_image)의 배포를 마친다"
  fi
  remove_idle
  if [[ "$live_role" == legacy ]] || [[ "$live_role" == worker && "$live_contract" != "$AIDO_WORKER_CONTRACT" ]]; then
    start_idle handoff
    switch_traffic
  fi
  # 첫 작업을 꺼내기 전에 기록한다. 기동 직후 장애가 나도 구형 워커가 부분 처리 결과를 덮을 수 없다.
  write_state "$contract_file" "$AIDO_WORKER_CONTRACT"
  start_idle worker
  switch_traffic
fi

inspect_slot "$live" "$live_port"
if [[ "$slot_role" != worker || "$slot_image" != "$REGISTRY-api:$IMAGE_TAG" || "$slot_contract" != "$AIDO_WORKER_CONTRACT" ]] \
    || ! healthy "$live_port"; then
  fail "최종 응답 슬롯과 워커를 확인하지 못했다"
fi
write_state "$STATE_DIR/last_deployed_sha" "$IMAGE_TAG"
printf '%s %s deployed %s\n' "$(date -Is)" "${IMAGE_TAG:0:9}" "$live" >>"$STATE_DIR/history.log"

previous_tag="${previous_image##*:}"
if [[ "$previous_tag" != "$IMAGE_TAG" ]]; then
  docker images --filter "reference=$REGISTRY-*" --format '{{.Repository}}:{{.Tag}}' \
    | grep -vE ":(${IMAGE_TAG}|${previous_tag:-${last:-none}})$" | xargs -r docker rmi >/dev/null 2>&1 || true
fi
docker image prune -f >/dev/null || true
log "배포 완료: ${IMAGE_TAG:0:9} ($live)"
