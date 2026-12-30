#!/usr/bin/env bash
# Keep the management credential in this process only. No shell history or global login changes.
set +x
set -euo pipefail

run_setup() {
  node migration/setup.ts "$@"
}
if [[ ! -t 0 ]]; then
  echo 'Open this command in a local terminal, or use npm run cms:setup for noninteractive use.' >&2
  exit 1
fi

if [[ "${1:-}" != "--github-only" ]]; then
  echo 'Use Settings → CMA tokens in the Stone Walker Contentful space.'
  read -r -s -p 'Contentful management token (hidden): ' CONTENTFUL_MANAGEMENT_TOKEN
  printf '\n'
  [[ -n "$CONTENTFUL_MANAGEMENT_TOKEN" ]] || exit 1
  export CONTENTFUL_MANAGEMENT_TOKEN
  # Only repeat the read-only check after the user grants organization access.
  until run_setup; do
    status=$?
    [[ "$status" == 77 ]] || exit "$status"
    read -r -p 'After authorizing the token, press Enter to retry, or q to quit. ' choice
    [[ -z "$choice" ]] || exit 77
  done
  read -r -p 'Publish the Stone Walker import to the space shown above? [y/N] ' choice
  [[ "$choice" =~ ^[Yy]$ ]] || exit 0
  run_setup --publish
  unset CONTENTFUL_MANAGEMENT_TOKEN
  npm run build:cms
fi

read -r -p 'Configure and deploy highland-walker/stone-walker-landing on GitHub Pages? [y/N] ' choice
[[ "$choice" =~ ^[Yy]$ ]] || exit 0
if ! gh api repos/highland-walker/stone-walker-landing --jq '.permissions.admin' 2>/dev/null | grep -qx true; then
  echo 'The current GitHub CLI user cannot configure this repository.'
  read -r -s -p 'Temporary GitHub token for this repository (hidden, Enter to skip): ' GH_TOKEN
  printf '\n'
  [[ -n "$GH_TOKEN" ]] || exit 0
  export GH_TOKEN
fi
run_setup --github
