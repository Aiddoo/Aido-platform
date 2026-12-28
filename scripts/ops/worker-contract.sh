#!/usr/bin/env bash
# 이전 워커가 새 작업의 발송 조건이나 처리 이력을 읽지 못할 때만 올린다.
# 배포 잠금 안에서 checkout 전에 대상 커밋의 이 파일을 검사하고, 기동 전에 같은 검사를 반복한다.
set -euo pipefail

AIDO_WORKER_CONTRACT=1
export AIDO_WORKER_CONTRACT
contract_file="${STATE_DIR:-$HOME/apps/deploy-state}/worker_contract"
minimum_contract=0
if [[ -e "$contract_file" ]]; then
  minimum_contract="$(cat "$contract_file")"
  if [[ ! "$minimum_contract" =~ ^[1-9][0-9]{0,5}$ ]] || ((minimum_contract > AIDO_WORKER_CONTRACT)); then
    echo "저장된 작업과 호환되지 않는 워커다. 같은 계약을 지원하는 이미지로 배포한다." >&2
    exit 1
  fi
fi
