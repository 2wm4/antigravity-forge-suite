#!/usr/bin/env bash
set -euo pipefail

TARGET_DIR="${HOME}/.gemini/config/plugins"
SKIP_VERTICALS=0
DRY_RUN=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target-dir) TARGET_DIR="$2"; shift 2 ;;
    --skip-verticals) SKIP_VERTICALS=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help)
      echo "Usage: ./install.sh [--target-dir DIR] [--skip-verticals] [--dry-run]"
      exit 0
      ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUITE_PLUGINS_ROOT="${SCRIPT_DIR}/plugins"

echo "=== Antigravity Forge Suite Installer ==="
echo "Target Plugins Dir : ${TARGET_DIR}"
echo "Include Verticals  : $((1 - SKIP_VERTICALS))"
echo "DryRun             : ${DRY_RUN}"
echo ""

[[ ${DRY_RUN} -eq 0 ]] && mkdir -p "${TARGET_DIR}"

clone_or_pull() {
  local name="$1"
  local url="$2"
  local dest="${TARGET_DIR}/${name}"
  if [[ -d "${dest}/.git" ]]; then
    echo "[GIT PULL ] ${name} -> ${dest}"
    [[ ${DRY_RUN} -eq 0 ]] && git -C "${dest}" pull --ff-only
  elif [[ -d "${dest}" ]]; then
    echo "[SKIP     ] ${name} exists at ${dest} without .git"
  else
    echo "[GIT CLONE] ${name} <- ${url}"
    [[ ${DRY_RUN} -eq 0 ]] && git clone "${url}" "${dest}"
  fi
}

sync_plugin() {
  local tag="$1"
  local name="$2"
  local src="${SUITE_PLUGINS_ROOT}/${name}"
  local dest="${TARGET_DIR}/${name}"
  echo "[${tag}] ${name} -> ${dest}"
  if [[ ${DRY_RUN} -eq 0 ]]; then
    rm -rf "${dest}"
    cp -R "${src}" "${dest}"
  fi
}

clone_or_pull "codex-gemini-forge" "https://github.com/2wm4/codex-gemini-forge.git"
clone_or_pull "doc-sniffer-guard"  "https://github.com/2wm4/doc-sniffer-guard.git"

sync_plugin "SYNC CORE" "quota-guard"

if [[ ${SKIP_VERTICALS} -eq 0 ]]; then
  for p in desktop-cua-forge authorized-re-lab genai-multimodal-forge ai-edu-forge; do
    sync_plugin "SYNC VRT " "${p}"
  done
fi

echo ""
if [[ ${DRY_RUN} -eq 1 ]]; then
  echo "DryRun complete — no files were modified."
else
  echo "Installation complete! Antigravity hot-loads plugins automatically on your next turn."
  echo "Toggle the 4 standby vertical plugins on demand in Antigravity -> Customizations -> Plugins."
fi
