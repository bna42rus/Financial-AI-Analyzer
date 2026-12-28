#!/usr/bin/env bash
# Hotfix only the owner-side launcher of the specified already installed
# d3f123da release. No deploy, systemd change, group edit, application writes,
# full gate invocation, model grant or model transport.
set -Eeuo pipefail; umask 077
[[ $# -ge 4 && $# -le 6 ]]
repo=$1; tool=$2; tree=$3; mode=$4; cap=${5:-100}; pkg=${6:-smoke-v1}
target=d3f123da38158294dc643ccf594a8d13f0f6b418
rtree=7a8d8a65db241b55ce272edad2f6a7864df58ec0
[[ $tool =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ && $pkg =~ ^(smoke-v1|advice-v1)$ && $mode =~ ^(preflight|prepare-fixtures)$ ]]
test "$(git -C "$repo" rev-parse "$tool^{tree}")" = "$tree"
test "$(git -C "$repo" rev-parse "$target^{tree}")" = "$rtree"
test "$(git -C "$repo" rev-parse "$tool^")" = "$target"
# No runtime/migration/suite/financial changes even if the caller uses a
# different tree. The old release's runtime attestation remains mandatory.
files=$(git -C "$repo" diff --name-only "$target" "$tool")
while IFS= read -r f; do case "$f" in
 tools/financial-agent-native/staging_owner.py|tools/financial-agent-native/installed-sidecar.sh|tools/financial-agent-native/test_campaign.py|tools/financial-agent-native/README.md);;*)echo AGENT_HOTFIX_DIFF_NOT_OPERATOR_ONLY >&2;exit 2;;esac;done <<< "$files"
python3 -I -c 'import re,sys;from decimal import Decimal as D;v=sys.argv[1];sys.exit(0 if re.fullmatch(r"(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?",v) and 0<D(v)<=1000 else 2)' "$cap"
active=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
[[ "$active" == "/srv/cashneuro/staging/backend-releases/$target/apps/api" ]] || { echo AGENT_INSTALLED_RELEASE_CHANGED >&2;exit 2; }
# The temporary file is brand new, root-owned mode 0600 under root-only 0700;
# no permissions, ownership, memberships or files of the release are changed.
d=$(sudo /usr/bin/mktemp -d /run/cashneuro-native-sidecar.XXXXXXXX)
[[ "$d" =~ ^/run/cashneuro-native-sidecar\.[A-Za-z0-9]{8}$ ]]
trap 'sudo /usr/bin/rm -f -- "$d/staging_owner.py"; sudo /usr/bin/rmdir -- "$d"' EXIT
git -C "$repo" show "$tool:tools/financial-agent-native/staging_owner.py" | sudo /usr/bin/python3 -IB -c '
import hashlib,os,re,stat,sys
d=sys.argv[1];s=os.lstat(d)
if not re.fullmatch(r"/run/cashneuro-native-sidecar\.[A-Za-z0-9]{8}",d) or not stat.S_ISDIR(s.st_mode) or s.st_uid or s.st_mode&0o077:raise SystemExit("AGENT_PRIVATE_HOTFIX_DIRECTORY_REQUIRED")
raw=sys.stdin.buffer.read(90001)
if len(raw)>90000 or hashlib.sha256(raw).hexdigest()!="873d9b078d11d96f9d3924f3263a30e9474d8de57ac1f5e9dc2869fd9e38d38b":raise SystemExit("AGENT_OPERATOR_BYTES_CHANGED")
fd=os.open(d+"/staging_owner.py",os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
with os.fdopen(fd,"wb") as f:f.write(raw);f.flush();os.fsync(f.fileno())
' "$d"
args=("$mode" "$target" --package "$pkg" --max-rub "$cap" --slots 3)
if [[ $mode == prepare-fixtures ]];then args+=(--confirm "$pkg" --renew-existing-test-seals);fi
sudo /usr/bin/python3 -IB "$d/staging_owner.py" "${args[@]}"
