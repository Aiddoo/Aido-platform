#!/usr/bin/env bash
# deploy.test.mjs가 전용 디렉터리에서 이 파일을 실제 명령 이름으로 연결한다.
set -eu
cd "$STATE_DIR"
event() { echo "$*" >> events; }
container_id() {
  if [[ "$FAIL_AT" == replacement && "$1" == green && "$(cat reloads)" == 2 ]]; then
    echo replacement
  else
    echo "$1"
  fi
}
command_name="${0##*/}"
case "$command_name" in
  git)
    case "$1" in
      rev-parse) cat tools-sha ;;
      show)
        [[ "$2" == "$DEPLOY_SHA:scripts/ops/worker-contract.sh" ]]
        cat target-contract
        ;;
      merge-base)
        [[ "$2" == --is-ancestor ]]
        if [[ "$4" == "$(cat tools-sha)" ]]; then
          [[ "$3" == "$DEPLOY_SHA" && "$FAIL_AT" != off-main ]]
        else
          [[ "$3" == "$(cat last_deployed_sha)" && "$4" == "$DEPLOY_SHA" && "$FAIL_AT" != rollback ]]
        fi
        ;;
      *) exit 2 ;;
    esac
    ;;
  stat) echo 600 ;;
  sleep) ;;
  flock) [[ "$*" == '-n 9' && "$FAIL_AT" != locked ]] ;;
  pgrep) cat workers ;;
  comm)
    if [[ "$FAIL_AT" == comparison && "$1" == -12 && "$(cat reloads)" == 2 ]]; then exit 2; fi
    if [[ "$FAIL_AT" == drain-port && "$1" == -12 && "$(cat reloads)" == 2 ]]; then touch drained; fi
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
        if [[ "$FAIL_AT" == restore-reload && "$count" == 3 ]]; then exit 1; fi
        cp "$UPSTREAM_FILE" loaded-upstream
        if [[ "$FAIL_AT" == replacement && "$count" == 2 ]]; then cp green replacement; fi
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
    if [[ "$slot" == green && "$(cat reloads)" == 2 && ( "$FAIL_AT" == handoff-health || "$FAIL_AT" == restore-reload ) ]]; then exit 1; fi
    if [[ "$FAIL_AT" == worker-health && "$slot" == blue && "$(cat reloads)" == 3 ]]; then exit 1; fi
    if [[ "$FAIL_AT" == live-health && "$slot" == green ]]; then exit 1; fi
    test -e "$slot" || exit 1
    if [[ "$FAIL_AT" == handoff-redirect && "$slot" == green && "$(cat reloads)" == 2 ]]; then
      printf '302'
    else
      printf '200'
    fi
    ;;
  docker)
    case "$1" in
      login)
        [[ "$*" == 'login ghcr.io -u x-access-token --password-stdin' && "$(cat)" == fixture-token ]]
        touch "$DOCKER_CONFIG/auth"
        ;;
      image)
        ref="${!#}"
        if [[ "$2" == rm ]]; then event "prune $ref"; exit 0; fi
        if [[ "$ref" == "$(cat api-ref)" ]]; then
          kind=api
        elif [[ "$ref" == "$(cat migrate-ref)" ]]; then
          kind=migrate
        elif [[ "$ref" == "$REGISTRY-api:$DEPLOY_SHA" && "$2" == inspect ]]; then
          cat stale-tag
          exit 0
        else
          exit 2
        fi
        case "$2" in
          inspect)
            [[ "$4" == *'.RepoDigests'* && "$4" == *'.ID'* && "$4" == *'.Architecture'* ]]
            cat "cache-$kind"
            ;;
          pull)
            [[ "$3" == --platform && "$4" == linux/arm64 && -e "$DOCKER_CONFIG/auth" ]]
            event "pull $ref"
            cp "remote-$kind" "cache-$kind"
            ;;
          *) exit 2 ;;
        esac
        ;;
      images) cat inventory ;;
      ps)
        if [[ -e blue && ! -e blue-created && ! ( "$FAIL_AT" == migration-port && -e migration-state ) ]]; then
          echo 'blue 127.0.0.1:8080->8080/tcp'
        fi
        if [[ "$FAIL_AT" == handoff-port && "$(cat reloads)" == 2 ]]; then exit 0; fi
        if [[ "$FAIL_AT" == drain-port && -e drained ]]; then exit 0; fi
        if [[ -e green && ! -e green-created ]]; then echo "$(container_id green) 127.0.0.1:8081->8080/tcp"; fi
        ;;
      inspect)
        if [[ "$3" == *'.State.ExitCode'* ]]; then
          cat migration-state
        else
          [[ "$3" == *'{{.Image}}'* && "$3" == *'{{.Config.Image}}'* ]]
          if [[ "$FAIL_AT" == live-inspect && "${!#}" == green ]]; then exit 1; fi
          cat "${!#}"
          # 출력이 정상이어도 명령이 실패하면 검증에 쓸 수 없다.
          if [[ "$FAIL_AT" == worker-inspect && "${!#}" == blue && "$(cat reloads)" == 3 ]]; then exit 1; fi
        fi
        ;;
      start)
        [[ "$*" == 'start --attach migrate' ]]
        event migrate
        if [[ "$FAIL_AT" == migrate ]]; then echo 'exited|1'; else echo 'exited|0'; fi > migration-state
        ;;
      stop)
        if [[ "$FAIL_AT" == stop ]]; then exit 1; fi
        event "stop ${!#}"
        ;;
      rm)
        rm "${!#}"
        if [[ "$FAIL_AT" == final-id && "${!#}" == blue && -f green ]]; then
          sed "s/$(cut -d'|' -f1 cache-api)/$(cut -d'|' -f1 stale-tag)/" green > wrong
          mv wrong green
        fi
        ;;
      compose)
        [[ "$2" == --env-file && "$4" == -f && "$5" == docker-compose.prod.yml ]]
        if [[ "$3" == apps/api/.env.migrate ]]; then
          [[ "$6" == config && "$7" == --quiet && "$8" == migrate ]]
          grep -q '^DATABASE_URL=.' apps/api/.env.migrate
          exit
        fi
        [[ "$3" == apps/api/.env ]]
        shift 5
        slot="${!#}"
        slot="${slot#api-}"
        case "$1" in
          config)
            [[ "$2" == --images && "$3" == api-* ]]
            cat api-compose
            ;;
          ps)
            if [[ -e "$slot" ]]; then container_id "$slot"; fi
            ;;
          --env-file)
            [[ "$2" == apps/api/.env.migrate && "$3" == create && "$*" == *'--pull never'* && "$slot" == migrate ]]
            id="$(cut -d'|' -f1 cache-migrate)"
            if [[ "$FAIL_AT" == migrate-id ]]; then id="$(cut -d'|' -f1 stale-tag)"; fi
            printf '%s|%s\n' "$(cat migrate-compose)" "$id" > migrate
            ;;
          rm) rm -f "$slot" "$slot-created" ;;
          create)
            [[ "$*" == *'--pull never'* ]]
            if [[ "$AIDO_DEPLOY_HANDOFF" == true ]]; then
              role=handoff
            else
              role=worker
              test "$(cat worker_contract)" == "$AIDO_WORKER_CONTRACT"
            fi
            id="$(cut -d'|' -f1 cache-api)"
            if [[ "$FAIL_AT" == api-id ]]; then id="$(cut -d'|' -f1 stale-tag)"; fi
            if [[ "$FAIL_AT" == wrong-role ]]; then role=handoff; fi
            echo "$(cat api-compose)|$id|$AIDO_WORKER_CONTRACT|$role|enabled" > "$slot"
            touch "$slot-created"
            ;;
          up)
            [[ "$*" == *'--no-recreate'* && "$*" == *'--pull never'* && -e "$slot-created" ]]
            role="$(cut -d'|' -f4 "$slot")"
            event "start $slot $role"
            if [[ "$FAIL_AT" == "$role" ]]; then exit 1; fi
            rm "$slot-created"
            ;;
          *) exit 2 ;;
        esac
        ;;
      *) exit 2 ;;
    esac
    ;;
  *) exit 2 ;;
esac
