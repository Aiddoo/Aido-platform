#!/usr/bin/env bash
set -eu
for image in api migrate; do
  repository="ghcr.io/aiddoo/aido-platform-$image"
  ref="$repository:$IMAGE_TAG"
  run_ref="$repository:ci-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  case "$*" in
    "image tag $ref $run_ref") touch "$image-tagged" ;;
    "push $run_ref") test -e "$image-tagged" && touch "$image-pushed" ;;
    "buildx imagetools inspect $run_ref --format {{.Manifest.Digest}}") test -e "$image-pushed" && cat "$image-run-digest" ;;
    "push $ref") echo "$image" >> sha-tags ;;
    "buildx imagetools inspect $ref --format {{.Manifest.Digest}}") grep -qx "$image" sha-tags && cat "$image-sha-digest" ;;
    *) continue ;;
  esac
  exit $?
done
exit 1
