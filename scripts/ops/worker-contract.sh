#!/usr/bin/env bash
# 이전 워커가 새 작업의 발송 조건이나 처리 이력을 읽지 못할 때만 올린다.
# 과거 커밋의 셸 코드를 실행하지 않고 계약 번호만 읽는다. checkout 전과 기동 전에 같은 검사를 한다.
set -euo pipefail

AIDO_WORKER_CONTRACT=1
target_contract="$(git show "${DEPLOY_SHA:?}:scripts/ops/worker-contract.sh" | sed -n 's/^AIDO_WORKER_CONTRACT=//p')"
if [[ ! "$target_contract" =~ ^[1-9][0-9]{0,5}$ ]] || ((target_contract > AIDO_WORKER_CONTRACT)); then
  echo "배포 대상의 작업 계약을 확인할 수 없다." >&2
  exit 1
fi
export AIDO_WORKER_CONTRACT="$target_contract"
contract_file="${STATE_DIR:-$HOME/apps/deploy-state}/worker_contract"
minimum_contract=0
if [[ -e "$contract_file" ]]; then
  minimum_contract="$(cat "$contract_file")"
  if [[ ! "$minimum_contract" =~ ^[1-9][0-9]{0,5}$ ]] || ((minimum_contract > AIDO_WORKER_CONTRACT)); then
    echo "저장된 작업과 호환되지 않는 워커다. 같은 계약을 지원하는 이미지로 배포한다." >&2
    exit 1
  fi
fi
