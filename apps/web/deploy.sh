#!/usr/bin/env bash
# Deploys the web app on the EC2 server: pull, rebuild the image, restart the container on port 80.
#   ./apps/web/deploy.sh
set -euo pipefail

IMAGE=daab-web
NAME=daab-web

# The whole script sits in a function so bash has read it all before `git pull` can change the file.
main() {
  local web root env_file keys_dir
  web="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  root="$(cd "$web/../.." && pwd)"
  env_file="$web/.env"
  keys_dir="${DAAB_KEYS_DIR:-$HOME/daab-keys}"
  cd "$root"

  if [[ ! -f "$env_file" ]]; then
    echo "Missing $env_file (copy apps/web/.env.example and fill it in)." >&2
    exit 1
  fi

  git pull --ff-only

  # A value from .env, without surrounding quotes or a Windows line ending.
  value() {
    sed -n "s/^[[:space:]]*$1=//p" "$env_file" | tail -n 1 | tr -d '\r' |
      sed -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
  }

  local name v
  for name in GEMINI_API_KEY TURNSTILE_SECRET_KEY VITE_TURNSTILE_SITE_KEY; do
    [[ -n "$(value "$name")" ]] || echo "Warning: $name is empty in .env, so AI will not work." >&2
  done

  # Without these the app still runs, but Firebase sends its own plain email instead of Daab's.
  local key_file key_json
  key_file="$(value FIREBASE_SERVICE_ACCOUNT_FILE)"
  key_json="$(value FIREBASE_SERVICE_ACCOUNT_JSON)"
  if [[ -z "$key_json" ]]; then
    if [[ -z "$key_file" ]]; then
      echo "Warning: no Firebase service account in .env, so Daab's account emails are off." >&2
    elif [[ "$key_file" == /keys/* && ! -f "$keys_dir/${key_file#/keys/}" ]]; then
      echo "Warning: FIREBASE_SERVICE_ACCOUNT_FILE=$key_file, but $keys_dir/${key_file#/keys/} does not exist." >&2
    fi
  fi
  for name in GMAIL_SMTP_USER GMAIL_SMTP_APP_PASSWORD APP_URL; do
    [[ -n "$(value "$name")" ]] || echo "Warning: $name is empty in .env, so Daab's account emails will not work as expected." >&2
  done

  # Only the VITE_ values reach the build. An empty one is left unset, not passed as "".
  local build_args=()
  for name in VITE_TURNSTILE_SITE_KEY VITE_PUBLIC_HOST VITE_ENABLE_AGENT VITE_DAUOB_ENDPOINT VITE_DOCUMENT_ANALYSIS_ENDPOINT; do
    v="$(value "$name")"
    if [[ -n "$v" ]]; then build_args+=(--build-arg "$name=$v"); fi
  done

  # The running container is only replaced once the new image has built.
  docker build -f apps/web/Dockerfile ${build_args[@]+"${build_args[@]}"} -t "$IMAGE" .

  # .env is mounted for the server to read itself: `--env-file` would keep the quotes in the values.
  # PORT and NODE_ENV come from the image and win over the file.
  local run_args=(
    -d --name "$NAME" --restart unless-stopped
    -p 80:8080
    -v "$env_file:/app/apps/web/.env:ro"
    -v daab-data:/data
    -e DAUOB_DATA_FILE=/data/dauob-inbox.json
  )
  # Optional: the Firebase service account, as FIREBASE_SERVICE_ACCOUNT_FILE=/keys/<file>.json
  if [[ -d "$keys_dir" ]]; then run_args+=(-v "$keys_dir:/keys:ro"); fi

  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run "${run_args[@]}" "$IMAGE"

  for _ in $(seq 1 30); do
    if curl -fsS http://127.0.0.1/api/health >/dev/null 2>&1; then
      echo "Deployed: /api/health answers."
      docker image prune -f >/dev/null
      return 0
    fi
    sleep 2
  done
  echo "The server did not answer /api/health. Last log lines:" >&2
  docker logs --tail 50 "$NAME" >&2
  return 1
}

main "$@"
exit
