#!/usr/bin/env bash
set -eu
for image in api migrate; do
  repository="ghcr.io/aiddoo/aido-platform-$image"
  ref="$repository:$IMAGE_TAG"
  run_ref="$repository:ci-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  digest="$(cat "$image-digest")"
  case "$*" in
    "image tag $ref $run_ref") touch "$image-tagged" ;;
    "push --platform linux/arm64 $run_ref") test -e "$image-tagged" && touch "$image-pushed" ;;
    "buildx imagetools inspect $run_ref --format {{.Manifest.Digest}}") test -e "$image-pushed" && printf '%s' "$digest" ;;
    "buildx imagetools inspect $repository@$digest --raw") cat "$image-manifest" ;;
    "push --platform linux/arm64 $ref") echo "$image" >> sha-tags ;;
    *) continue ;;
  esac
  exit $?
done
exit 1
