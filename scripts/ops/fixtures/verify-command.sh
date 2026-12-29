#!/usr/bin/env bash
set -eu
case "${0##*/}" in
  docker)
    [[ "$1 $2 $3" == 'buildx imagetools inspect' && "$5" == --format && "$6" == '{{.Manifest.Digest}}' ]]
    for image in api migrate; do
      if [[ "$4" == "ghcr.io/aiddoo/aido-platform-$image:$EXPECTED_TAG" ]]; then
        mkdir "$image-resolved"
        cat "$image-digest"
        exit 0
      fi
    done
    exit 1
    ;;
  gh)
    [[ "$1 $2" == 'attestation verify' ]]
    for image in api migrate; do
      if [[ "$3" == "oci://ghcr.io/aiddoo/aido-platform-$image@$(cat "$image-digest")" ]]; then
        shift 3
        [[ "$*" == "--repo $GITHUB_REPOSITORY --signer-workflow $GITHUB_REPOSITORY/.github/workflows/ci.yml --source-ref refs/heads/main --source-digest $DEPLOY_SHA --limit 1000 --format json" ]]
        cat "$image-verification"
        [[ "$image" != "$REJECT_SIGNATURE" ]]
        exit 0
      fi
    done
    exit 1
    ;;
  *) exit 2 ;;
esac
