#!/usr/bin/env bash
set -Eeuo pipefail

readonly container="nextcloud-aio-nextcloud"
readonly occ=(docker exec --user www-data "$container" php occ)
readonly apps=(
  assistant
  calendar
  collectives
  deck
  forms
  tables
  approval
  groupfolders
  workflowengine
  richdocuments
  context_chat
)

if ! docker inspect "$container" >/dev/null 2>&1; then
  echo "Nextcloud AIO app container is missing." >&2
  exit 70
fi
if [[ "$(docker inspect --format '{{.State.Health.Status}}' "$container")" != healthy ]]; then
  echo "Nextcloud AIO app container is not healthy." >&2
  exit 71
fi

failed=()
for app in "${apps[@]}"; do
  if "${occ[@]}" app:enable "$app" --no-interaction >/dev/null 2>&1; then
    printf 'enabled %s\n' "$app"
    continue
  fi
  if "${occ[@]}" app:install "$app" --no-interaction && \
    "${occ[@]}" app:enable "$app" --no-interaction; then
    printf 'installed and enabled %s\n' "$app"
  else
    printf 'failed %s\n' "$app" >&2
    failed+=("$app")
  fi
done

"${occ[@]}" status --output=json | jq -e '.installed == true and .maintenance == false' >/dev/null
"${occ[@]}" app:list

if ((${#failed[@]})); then
  printf 'Some requested apps were unavailable or incompatible: %s\n' "${failed[*]}" >&2
  exit 1
fi
