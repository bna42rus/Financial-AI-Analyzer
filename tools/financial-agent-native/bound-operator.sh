#!/usr/bin/env bash
# Install only immutable root operator assets; never touch an installed
# financial release, app UID/GID memberships, financial limits or offline gate.
set -Eeuo pipefail; umask 077
[[ $# -ge 4 ]]
repo=$1; tool=$2; tree=$3; mode=$4; shift 4
target=d3f123da38158294dc643ccf594a8d13f0f6b418
rtree=7a8d8a65db241b55ce272edad2f6a7864df58ec0
[[ $tool =~ ^[0-9a-f]{40}$ && $tree =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool^{tree}")" = "$tree"
test "$(git -C "$repo" rev-parse "$target^{tree}")" = "$rtree"
git -C "$repo" merge-base --is-ancestor 0eaab46cc1d80b15b9263b4584984c33aa5fae8e "$tool"
files=$(git -C "$repo" diff --name-only "$target" "$tool")
while IFS= read -r f;do case "$f" in
 tools/financial-agent-native/staging_owner.py|tools/financial-agent-native/registered_empty_zone.mjs|tools/financial-agent-native/bound-operator.sh|tools/financial-agent-native/installed-sidecar.sh|tools/financial-agent-native/test_campaign.py|tools/financial-agent-native/test_empty_zone.mjs|tools/financial-agent-native/README.md);;*)echo AGENT_OPERATOR_DIFF_NOT_OPS_ONLY >&2;exit 2;;esac;done <<< "$files"
case "$mode" in
 fix-empty-zone) [[ $# == 0 ]]; lane=maintenance;args=(fix-empty-zone "$target" --package smoke-v1 --dataset empty_workspace --trial first --slots 3 --max-rub 100 --confirm fix-empty-zone);;
 preflight) [[ $# == 0 ]]; lane=maintenance;args=(preflight "$target" --package smoke-v1 --dataset all --trial first --slots 3 --max-rub 100);;
 run|status|cancel)
   # No default cap, slots, trial, package or implied approval on a paying lane.
   # The previously shipped transient repair cannot enter this installed path.
   lane=campaign;pkg=;trial=;slots=;cap=;confirm=;ds=all;dsSeen=0;freeWeb=0
   while (($#)); do case "$1" in
    --package) [[ -z "$pkg" && $# -ge 2 && -n "$2" ]];pkg=$2;shift 2;;
    --trial) [[ -z "$trial" && $# -ge 2 && -n "$2" ]];trial=$2;shift 2;;
    --slots) [[ -z "$slots" && $# -ge 2 && -n "$2" ]];slots=$2;shift 2;;
    --max-rub) [[ -z "$cap" && $# -ge 2 && -n "$2" ]];cap=$2;shift 2;;
    --confirm) [[ -z "$confirm" && $# -ge 2 && -n "$2" ]];confirm=$2;shift 2;;
    --dataset) [[ $dsSeen == 0 && $# -ge 2 ]];ds=$2;dsSeen=1;shift 2;;
    --reviewed-free-public-search) [[ "$mode" == run && $freeWeb == 0 ]];freeWeb=1;shift;;
    *)echo AGENT_UNKNOWN_OPTION >&2;exit 2;;esac;done
   [[ "$pkg" =~ ^(smoke-v1|advice-v1)$ && "$trial" =~ ^[a-z][a-z0-9-]{0,40}$ && "$slots" =~ ^[1-8]$ && "$ds" =~ ^(all|empty_workspace|standard_ledger|goal_history|credit_ledger)$ ]]
   [[ "$cap" =~ ^(0|[1-9][0-9]{0,3})(\.[0-9]{1,2})?$ ]]
   python3 -I -c 'from decimal import Decimal as D;import sys;sys.exit(0 if 0<D(sys.argv[1])<=1000 else 2)' "$cap"
   args=("$mode" "$target" --package "$pkg" --trial "$trial" --slots "$slots" --max-rub "$cap" --dataset "$ds")
   if [[ "$mode" == run || "$mode" == cancel ]];then [[ "$confirm" == "$pkg" ]] || { echo AGENT_NEW_EXPLICIT_BUDGET_CONFIRMATION_REQUIRED >&2;exit 2; };args+=(--confirm "$pkg")
   else [[ -z "$confirm" ]];fi
   if ((freeWeb));then args+=(--reviewed-free-public-search);fi;;
 *)echo AGENT_EXPLICIT_OPERATOR_ACTION_REQUIRED >&2;exit 2;;
esac
if [[ $mode != status && $mode != cancel ]];then
 [[ "$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)" == "/srv/cashneuro/staging/backend-releases/$target/apps/api" ]] || { echo AGENT_INSTALLED_RELEASE_CHANGED >&2;exit 2; }
fi
# Compare exact package bytes again under root before installation; named
# files cannot be symlinks, executable redirections, or replacements.
bundle=b64be772e03f734c5ed5a7e3fa1f9d1fa36bfa8947d7685828f30ad40c591998
dst=/usr/local/lib/cashneuro-financial-agent-operator-v1/$target/$lane/$bundle
{ for name in staging_owner.py registered_empty_zone.mjs; do git -C "$repo" show "$tool:tools/financial-agent-native/$name"|base64 -w0; printf '\n';done; } | sudo /usr/bin/python3 -IB -c '
import os,sys,stat,hashlib,base64,re
from pathlib import Path
dst=Path(sys.argv[1]);root=Path("/usr/local/lib/cashneuro-financial-agent-operator-v1");target="d3f123da38158294dc643ccf594a8d13f0f6b418"
expected={"staging_owner.py":"faab01ece290badd37c2c866862e366287de820ea2962da7c3ccd6ceeecffbaa","registered_empty_zone.mjs":"78c616f8918c11d8f9e27294d61d6546bc6fe99531529155a7f8ae71cf4ea51a"}
if not re.fullmatch(str(root)+"/"+target+"/(?:maintenance|campaign)/b64be772e03f734c5ed5a7e3fa1f9d1fa36bfa8947d7685828f30ad40c591998",str(dst)):raise SystemExit("AGENT_UNTRUSTED_OPERATOR_PATH")
raw=sys.stdin.buffer.read(200001);lines=raw.splitlines()
if len(raw)>200000 or len(lines)!=2:raise SystemExit("AGENT_OPERATOR_SIZE_INVALID")
h=hashlib.sha256();files=[]
for (name,digest),line in zip(expected.items(),lines,strict=True):
 b=base64.b64decode(line,validate=True)
 if hashlib.sha256(b).hexdigest()!=digest:raise SystemExit("AGENT_OPERATOR_BYTES_CHANGED")
 h.update(name.encode()+b"\0"+bytes.fromhex(digest));files.append((name,b))
if h.hexdigest()!=dst.name:raise SystemExit("AGENT_OPERATOR_BUNDLE_CHANGED")
for d in (*reversed(dst.parents),dst):
 if not d.exists() and (d==root or root in d.parents):d.mkdir(mode=0o700,exist_ok=True)
 s=d.lstat()
 if not stat.S_ISDIR(s.st_mode) or s.st_uid or s.st_mode&0o022 or (d==root or root in d.parents) and s.st_mode&0o077:raise SystemExit("AGENT_UNTRUSTED_OPERATOR_DIRECTORY")
for name,b in files:
 p=dst/name
 try:fd=os.open(p,os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_WRONLY,0o500)
 except FileExistsError:
  fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK);s=os.fstat(fd)
  with os.fdopen(fd,"rb") as f:
   if not stat.S_ISREG(s.st_mode) or s.st_uid or s.st_mode&0o022 or s.st_nlink!=1 or s.st_size!=len(b) or f.read(len(b)+1)!=b:raise SystemExit("AGENT_OPERATOR_DIVERGED")
 else:
  with os.fdopen(fd,"wb") as f:f.write(b);f.flush();os.fsync(f.fileno())
fd=os.open(dst,os.O_DIRECTORY|os.O_NOFOLLOW);os.fsync(fd);os.close(fd)
' "$dst"
sudo /usr/bin/python3 -IB "$dst/staging_owner.py" "${args[@]}"
