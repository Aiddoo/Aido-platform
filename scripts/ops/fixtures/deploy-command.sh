#!/usr/bin/env bash
# deploy.test.mjs가 전용 디렉터리에서 이 파일을 실제 명령 이름으로 연결한다.
set -eu
cd "$STATE_DIR"
event() { echo "$*" >> events; }
command_name="${0##*/}"
case "$command_name" in
  git)
    if [[ "$1" == rev-parse ]]; then echo "$DEPLOY_SHA"; fi
    ;;
  stat) echo 600 ;;
  sleep|flock) ;;
  pgrep) cat workers ;;
  comm)
    if [[ "$FAIL_AT" == comparison && "$1" == -12 && "$(cat reloads)" == 2 ]]; then exit 2; fi
    command -p comm "$@"
    ;;
  sudo)
    case "$1" in
      tee|mv) "$@" ;;
      nginx) ;;
      systemctl)
        count=$(($(cat reloads) + 1))
        echo "$count" > reloads
        event "reload $count"
        if [[ "$FAIL_AT" == reload && "$count" -ge 2 ]]; then exit 1; fi
        if [[ "$FAIL_AT" == drain && "$count" == 2 ]]; then
          echo "$((count+1))" >> workers
        else
          echo "$((count+1))" > workers
        fi
        ;;
      *) exit 2 ;;
    esac
    ;;
  curl)
    port="${!#}"
    if [[ "$port" == *:8080/* ]]; then slot=blue; else slot=green; fi
    if [[ "$FAIL_AT" == handoff-health && "$slot" == green && "$(cat reloads)" == 2 ]]; then exit 1; fi
    if [[ "$FAIL_AT" == worker-health && "$slot" == blue && "$(cat reloads)" == 3 ]]; then exit 1; fi
    if [[ "$FAIL_AT" == live-health && "$slot" == green ]]; then exit 1; fi
    test -e "$slot"
    ;;
  docker)
    case "$1" in
      image|images) ;;
      ps)
        if [[ -e blue ]]; then echo 'blue 127.0.0.1:8080->8080/tcp'; fi
        if [[ -e green ]]; then echo 'green 127.0.0.1:8081->8080/tcp'; fi
        ;;
      inspect) cat "${!#}" ;;
      stop)
        if [[ "$FAIL_AT" == stop ]]; then exit 1; fi
        event "stop ${!#}"
        ;;
      rm) rm "${!#}" ;;
      compose)
        shift 5
        slot="${!#}"
        slot="${slot#api-}"
        case "$1" in
          ps) if [[ -e "$slot" ]]; then echo "$slot"; fi ;;
          run) event migrate ;;
          rm) rm -f "$slot" ;;
          up)
            if [[ "$AIDO_DEPLOY_HANDOFF" == true ]]; then
              role=handoff
            else
              role=worker
              test "$(cat worker_contract)" == "$AIDO_WORKER_CONTRACT"
            fi
            event "start $slot $role"
            if [[ "$FAIL_AT" == "$role" ]]; then exit 1; fi
            echo "$REGISTRY-api:$IMAGE_TAG|$AIDO_WORKER_CONTRACT|$role|enabled" > "$slot"
            ;;
          *) exit 2 ;;
        esac
        ;;
      *) exit 2 ;;
    esac
    ;;
  *) exit 2 ;;
esac
