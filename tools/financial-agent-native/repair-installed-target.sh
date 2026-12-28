#!/usr/bin/env bash
set -Eeuo pipefail;umask 077
repo=$1;tool=$2;tree=$3;[[ $# == 3 && $tool =~ ^[a-f0-9]{40}$ && $tree =~ ^[a-f0-9]{40}$ ]]
target=2a9d00e01c50099d00ce2c51ebf8e9db8603f7ca
test "$(git -C "$repo" rev-parse "$tool^{tree}")" = "$tree"
test "$(git -C "$repo" rev-parse "$target^{tree}")" = 0a504fe0939d9bc76407945c471da518562578fa
git -C "$repo" merge-base --is-ancestor "$target" "$tool"
changed=$(git -C "$repo" diff --name-only "$target" "$tool")
while IFS= read -r f;do case "$f" in tools/financial-agent-native/repair_target.py|tools/financial-agent-native/repair-installed-target.sh|tools/financial-agent-native/target_gate.py|tools/financial-agent-native/staging_owner.py|tools/financial-agent-native/test_campaign.py|tools/financial-agent-native/README.md);;*)echo TARGET_NON_OPERATOR_CHANGES >&2;exit 2;;esac;done <<< "$changed"
test "$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)" = "/srv/cashneuro/staging/backend-releases/$target/apps/api"
dst=/run/cashneuro-target-repair-a23e168bee30fb0f583017056241751bf41359e641e96761352586b374e653d9
{ for name in repair_target.py target_gate.py;do git -C "$repo" show "$tool:tools/financial-agent-native/$name"|base64 -w0;printf '\n';done; } | sudo /usr/bin/python3 -IB -c '
import os,sys,stat,base64,hashlib
from pathlib import Path
d=Path("/run/cashneuro-target-repair-a23e168bee30fb0f583017056241751bf41359e641e96761352586b374e653d9")
files={"repair_target.py":"5469eb0c5002f9e757c23fe66100a4c8ac0412dbf5129f8436d3e7ac7d1f499a","target_gate.py":"d8baece793789b5d7d3bde14fd7b5c1f2d95c4681d7523ba17222dfb2a8dd61f"}
raw=sys.stdin.buffer.read(65537);assert len(raw)<=65536;lines=raw.splitlines();assert len(lines)==2
bundle=hashlib.sha256()
for (name,h),line in zip(files.items(),lines,strict=True):
 b=base64.b64decode(line,validate=True);assert h==hashlib.sha256(b).hexdigest();bundle.update(name.encode()+b"\0"+bytes.fromhex(h))
assert d.name=="cashneuro-target-repair-"+bundle.hexdigest()
assert all(stat.S_ISDIR(p.lstat().st_mode) and p.lstat().st_uid==0 and not p.lstat().st_mode&0o022 for p in (Path("/"),Path("/run")))
d.mkdir(mode=0o700,exist_ok=True);st=d.lstat();assert stat.S_ISDIR(st.st_mode) and st.st_uid==0 and not st.st_mode&0o077
for (name,h),line in zip(files.items(),lines,strict=True):
 b=base64.b64decode(line,validate=True);p=d/name
 try:fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o500)
 except FileExistsError:
  fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK);st=os.fstat(fd)
  with os.fdopen(fd,"rb") as f:assert stat.S_ISREG(st.st_mode) and st.st_uid==0 and st.st_nlink==1 and not st.st_mode&0o022 and st.st_size==len(b) and f.read(len(b)+1)==b
 else:
  with os.fdopen(fd,"wb") as f:f.write(b);f.flush();os.fsync(f.fileno())
'
sudo /usr/bin/python3 -IB "$dst/repair_target.py"
