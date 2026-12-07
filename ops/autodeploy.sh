#!/usr/bin/env bash
# Pulls the repository and restarts the services, but only when there is
# something new and the machine is idle. Once a day it also upgrades yt-dlp.
# A systemd timer runs this every few minutes as root; there is no push deploy
# from GitHub.
#
# Root runs the copy in /usr/local/sbin/cn-autodeploy, not the one in the
# checkout. The checkout belongs to the service user, so a process running as
# that user could change any file in it. Root therefore never runs or installs
# a file from the checkout. It asks GitHub itself which commit is on main, and
# it downloads this script and the unit files of exactly that commit from
# GitHub. The service user only fetches and resets its own checkout.
#
# The whole script lives inside main() so that bash has read all of it before
# any of it runs, because a deploy installs a new copy of this very file. For
# the same reason the exit sits on the line that calls main(), so that bash
# never reads past that line once the file has changed.

set -euo pipefail

REPO_DIR="/opt/cn-return-bot"
REPO_URL="https://github.com/Goodheart-Labs/cn-return-bot"
RAW_URL="https://raw.githubusercontent.com/Goodheart-Labs/cn-return-bot"
DEPLOY_BRANCH="main"
INSTALLED_SCRIPT="/usr/local/sbin/cn-autodeploy"
ENV_FILE="/etc/cn-return-bot/service.env"
SERVICE_USER="cnbot"
# A deploy runs the copy of this script that was installed before it. So a
# unit added to this list is first installed by the deploy after the one that
# adds it. A new unit must be installed by hand once (cp, daemon-reload,
# enable --now), as cn-fetch was on 2026-09-28, cn-walk for GOO-791,
# cn-feed-views for GOO-834 and cn-x-watch for GOO-851.
# cn-site-checks runs once a night from its timer, which is installed by hand
# too. A deploy during its run restarts it on the new code.
# cn-feed-views is left out while it is dormant. ops/README.md says how to
# start it again.
UNITS=(cn-claim-check cn-extraction cn-intake cn-fetch cn-walk cn-site-checks cn-x-watch)

# When yt-dlp was last upgraded. The file's modification time is the record.
YT_DLP_UPGRADE_STAMP="/var/lib/cn-autodeploy/yt-dlp-upgraded"
YT_DLP_UPGRADE_EVERY_MINUTES=1440

# Whether no service has work in flight or waiting. A restart or an upgrade
# kills the in-flight calls, and the callers do retry, but there is no reason
# to make them when waiting a few minutes for the queue to drain avoids it. A
# service that does not answer its health endpoint counts as idle, because the
# update may be the fix for whatever is wrong with it.
machine_is_idle() {
  local secret port health
  secret=$(grep -m1 '^SERVICE_AUTH_SECRET=' "$ENV_FILE" | cut -d= -f2-)
  for port in "${CLAIM_CHECK_PORT:-8787}" "${EXTRACTION_PORT:-8788}"; do
    if health=$(curl -fsS -m 5 -H "x-cn-service-key: $secret" "http://localhost:$port/health"); then
      if ! echo "$health" | jq -e '.inFlight + .waiting == 0' > /dev/null; then
        echo "busy on port $port"
        return 1
      fi
    fi
  done
}

main() {
  deploy_new_code
  upgrade_yt_dlp_once_a_day
}

deploy_new_code() {
  local here upstream
  # Root's own git and its own configuration, never the service user's.
  upstream=$(HOME=/root git ls-remote "$REPO_URL" "refs/heads/$DEPLOY_BRANCH" | cut -f1)
  if [ -z "$upstream" ]; then
    echo "GitHub did not name a commit for $DEPLOY_BRANCH"
    return 1
  fi
  # Every git call on the checkout runs as the owning user. This script runs
  # as root, and git refuses to read a repository owned by somebody else
  # unless it is told to.
  here=$(sudo -u "$SERVICE_USER" git -C "$REPO_DIR" rev-parse HEAD)
  if [ "$here" = "$upstream" ]; then
    return 0
  fi
  if ! machine_is_idle; then
    echo "deferring deploy of ${upstream:0:10} until the services are idle"
    return 0
  fi

  # Everything root installs is downloaded before anything changes, so a
  # failed download leaves the machine as it was and the next tick retries.
  staging=$(mktemp -d)
  trap 'rm -rf "$staging"' EXIT
  download_root_files "$upstream" "$staging"

  echo "deploying $DEPLOY_BRANCH ${upstream:0:10} (was ${here:0:10})"
  sudo -u "$SERVICE_USER" git -C "$REPO_DIR" fetch --quiet origin "$DEPLOY_BRANCH"
  sudo -u "$SERVICE_USER" git -C "$REPO_DIR" reset --hard "$upstream"
  sudo -u "$SERVICE_USER" bash -c "cd $REPO_DIR && ~/.bun/bin/bun install --frozen-lockfile"

  local file
  for file in "$staging"/*.service "$staging"/*.timer; do
    install -m 644 -o root -g root "$file" "/etc/systemd/system/$(basename "$file")"
  done
  # A new file moved over the old one leaves bash reading the old one, which
  # it still has open.
  install -m 755 -o root -g root "$staging/autodeploy.sh" "$INSTALLED_SCRIPT.new"
  mv -f "$INSTALLED_SCRIPT.new" "$INSTALLED_SCRIPT"
  systemctl daemon-reload
  # try-restart, not restart: it restarts only units that are already running.
  # A unit someone stopped on purpose must not be switched back on by a deploy.
  systemctl try-restart "${UNITS[@]}"
  echo "deployed ${upstream:0:10}"
}

# Downloads this script, cn-autodeploy.service and its timer, and the units in
# UNITS, all as of the given commit. A deploy runs the previous copy of this
# script, so its list can name a unit that the new commit removed. GitHub
# answers 404 for such a unit, and it is skipped, so that removing a service
# never stops a deploy halfway. Any other failure stops the deploy.
download_root_files() {
  local commit="$1" staging="$2" path unit
  for path in ops/autodeploy.sh ops/cn-autodeploy.service ops/cn-autodeploy.timer; do
    download "$commit" "$path" "$staging" required || return 1
  done
  for unit in "${UNITS[@]}"; do
    download "$commit" "ops/$unit.service" "$staging" optional || return 1
  done
}

download() {
  local commit="$1" path="$2" staging="$3" need="$4" target status
  target="$staging/$(basename "$path")"
  status=$(curl -sS -m 30 -o "$target" -w '%{http_code}' "$RAW_URL/$commit/$path")
  if [ "$status" = 200 ]; then
    return 0
  fi
  rm -f "$target"
  if [ "$status" = 404 ] && [ "$need" = optional ]; then
    return 0
  fi
  echo "downloading $path at ${commit:0:10} answered $status"
  return 1
}

# yt-dlp must follow YouTube's player, which changes every few weeks, and
# yt-dlp ships a fix each time. GitHub Actions installs the newest yt-dlp on
# every run, so this keeps the services machine about as current. Until
# GOO-603 the machine kept the version it was set up with. A failed upgrade
# fails this unit, after the deploy above has already happened, and it is
# tried again on the next tick.
#
# A new release can also break our own caption calls. yt-dlp 2026.12.06
# crashed on every call that asks for the web player first, which ours do, and
# no captions could be read for most of a day (GOO-916). So after an upgrade
# that changed the version, the machine reads one video's captions with it.
# When that fails, the version from before the upgrade goes back on, and the
# unit fails so that the journal shows it. The next day's upgrade tries the
# newest release again.
upgrade_yt_dlp_once_a_day() {
  local before after
  if [ -n "$(find "$YT_DLP_UPGRADE_STAMP" -mmin "-$YT_DLP_UPGRADE_EVERY_MINUTES" 2> /dev/null)" ]; then
    return 0
  fi
  if ! machine_is_idle; then
    echo "deferring the yt-dlp upgrade"
    return 0
  fi
  before=$(yt_dlp_version)
  as_service_user_with_pipx upgrade yt-dlp
  mkdir -p "$(dirname "$YT_DLP_UPGRADE_STAMP")"
  touch "$YT_DLP_UPGRADE_STAMP"
  after=$(yt_dlp_version)
  if [ "$after" = "$before" ]; then
    echo "yt-dlp stays at $before"
    return 0
  fi
  if captions_can_be_read; then
    echo "yt-dlp is at $after"
    return 0
  fi
  echo "yt-dlp $after could not read captions, so $before goes back on"
  as_service_user_with_pipx install --force "yt-dlp==$before"
  return 1
}

yt_dlp_version() {
  sudo -u "$SERVICE_USER" "/home/$SERVICE_USER/.local/bin/yt-dlp" --version
}

as_service_user_with_pipx() {
  sudo -u "$SERVICE_USER" env PIPX_HOME="/home/$SERVICE_USER/.local/pipx" PIPX_BIN_DIR="/home/$SERVICE_USER/.local/bin" pipx "$@"
}

# Reads one video's captions with the installed yt-dlp, through our own caption
# code (bun run check-yt-dlp). It runs as the service user, in the checkout,
# with the same environment as the services, the way their unit files set it.
captions_can_be_read() {
  local home="/home/$SERVICE_USER"
  systemd-run --quiet --wait --pipe --collect \
    -p User="$SERVICE_USER" \
    -p WorkingDirectory="$REPO_DIR" \
    -p EnvironmentFile="$ENV_FILE" \
    -p Environment="PATH=$home/.bun/bin:$home/.local/bin:/usr/local/bin:/usr/bin:/bin" \
    -p RuntimeMaxSec=10min \
    "$home/.bun/bin/bun" run check-yt-dlp
}

main "$@"; exit
