#!/usr/bin/env bash
# Fails when the two Linux binaries a WSL distro gets (docs/dev/wsl.md) are not what the Windows
# app may copy into any distro: static (no library of the distro is needed), a bridge that says
# hello and exits cleanly when its input closes, a hook that stays silent and exits 0 with no
# app around (rule 1). Usage: check-linux-bridge.sh <folder with vults-wsl and vults-hook>.
set -euo pipefail

dir=${1:?the folder with vults-wsl and vults-hook}

for bin in vults-wsl vults-hook; do
  [ -x "$dir/$bin" ] || { echo "check-linux-bridge: $dir/$bin is missing"; exit 1; }
  # A static binary has no interpreter: nothing to load from the distro.
  if readelf -l "$dir/$bin" | grep -q 'Requesting program interpreter'; then
    echo "check-linux-bridge: $bin is not static"
    exit 1
  fi
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -m 700 "$work/run" "$work/tmp"

# Its input is closed from the start: the hello, then a clean exit with its sockets removed.
# Only folders of this run are in its environment; where a login's runtime folder exists it
# binds there too, for the moment it lives.
if ! hello=$(XDG_RUNTIME_DIR="$work/run" TMPDIR="$work/tmp" "$dir/vults-wsl" </dev/null 2>"$work/log" | head -n 1); then
  echo "check-linux-bridge: the bridge did not exit cleanly when its input closed"
  cat "$work/log"
  exit 1
fi
case "$hello" in
  '{"t":"hello","magic":"vults-bridge",'*"$work/run/vults.sock"*) ;;
  *)
    echo "check-linux-bridge: the bridge did not say hello with its socket: $hello"
    cat "$work/log"
    exit 1
    ;;
esac
if [ -e "$work/run/vults.sock" ] || [ -e "$work/run/vults-relay.sock" ]; then
  echo "check-linux-bridge: the bridge left its socket behind"
  exit 1
fi

# No app and no bridge: the hook prints nothing and exits 0.
out=$(printf '%s' '{"hook_event_name":"PreToolUse","session_id":"s","cwd":"/tmp","tool_name":"Bash","tool_input":{"command":"ls"}}' |
  XDG_RUNTIME_DIR="$work/run" "$dir/vults-hook" --agent claude PreToolUse)
if [ -n "$out" ]; then
  echo "check-linux-bridge: the hook printed with no app around: $out"
  exit 1
fi

echo "check-linux-bridge: ok"
