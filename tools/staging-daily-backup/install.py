"""Install ONLY two changed operator modules in a new immutable bundle. No production service call."""
import fcntl, hashlib, json, os, re, shutil, stat, sys, tempfile
from pathlib import Path
BASE=Path('/usr/local/lib/cashneuro-ops-releases'); LINK=Path('/usr/local/lib/cashneuro-ops')
HERE=Path(__file__).absolute().parent
def check(ok,code):
    if not ok: raise ValueError(code)
def trusted_file(p):
    s=p.lstat()
    check(stat.S_ISREG(s.st_mode) and s.st_nlink==1 and s.st_uid==0 and not s.st_mode&0o022 and s.st_size<5*1024*1024,'UNTRUSTED_OPERATOR_FILE')
    return p.read_bytes()
def directory(p):
    s=p.lstat();check(stat.S_ISDIR(s.st_mode) and s.st_uid==0 and not s.st_mode&0o022 and p.resolve()==p,'UNTRUSTED_OPERATOR_DIRECTORY')
def digest(b):return hashlib.sha256(b).hexdigest()
def inputs(root,known):
    for p in (BASE,root):directory(p)
    for k in known:
        for d in (root/k).parents:
            if d==root:break
            directory(d)
    contents={k:trusted_file(root/k) for k in known}
    check(all(digest(b)==known[k] for k,b in contents.items()),'INSTALLED_OPERATOR_DIGEST_CHANGED')
    # Never discard unrecognized installed code/tools; runtime bytecode is not copied.
    found={str(p.relative_to(root)) for p in root.rglob('*') if not p.is_dir() and '__pycache__' not in p.parts}
    check(found==set(known)|{'source-commit'},'INSTALLED_OPERATOR_LAYOUT_CHANGED')
    check(trusted_file(root/'source-commit').decode().strip()==root.name,'OPERATOR_SOURCE_CHANGED')
    return contents
def install(sha):
    check(os.geteuid()==0 and bool(re.fullmatch('[a-f0-9]{40}',sha)),'ROOT_AND_IMMUTABLE_SHA_REQUIRED')
    check(HERE==Path('/srv/cashneuro/staging/backend-releases')/sha/'tools/staging-daily-backup','INSTALLED_STAGING_SOURCE_REQUIRED')
    for d in (HERE,*HERE.parents):directory(d)
    spec=json.loads(trusted_file(HERE/'bundle.json'));patches={'cashneuro_ops/'+f:trusted_file(HERE/f) for f in ('cli.py','backups.py')}
    check(set(spec['old'])==set(spec['new']) and {k for k in spec['old'] if spec['old'][k]!=spec['new'][k]}==set(patches),'BUNDLE_FILES_CHANGED')
    check(all(digest(raw)==spec['new'][p] for p,raw in patches.items()),'BUNDLE_DIGEST_CHANGED')
    for p,raw in patches.items():compile(raw,p,'exec')
    fd=os.open('/run/lock/cashneuro-assistant-install.lock',os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,'r+b') as lock:
        st=os.fstat(fd);check(st.st_uid==0 and stat.S_ISREG(st.st_mode) and st.st_nlink==1 and not st.st_mode&0o077,'UNTRUSTED_INSTALL_LOCK')
        fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        check(LINK.is_symlink() and LINK.lstat().st_uid==0,'UNTRUSTED_ACTIVE_LINK')
        src=LINK.resolve(strict=True);dst=BASE/sha
        check(src.parent==BASE and bool(re.fullmatch('[a-f0-9]{40}',src.name)),'UNTRUSTED_INSTALLED_BUNDLE')
        if src==dst:inputs(dst,spec['new']);return
        raw=inputs(src,spec['old']);raw.update(patches)
        directory(BASE);directory(BASE.parent)
        if dst.exists():inputs(dst,spec['new'])
        else:
            tmp=Path(tempfile.mkdtemp(prefix='.daily-',dir=BASE))
            try:
                for k,v in {**raw,'source-commit':(sha+'\n').encode()}.items():
                    p=tmp/k;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(v);p.chmod(0o644)
                for d in [tmp,*[p for p in tmp.rglob('*') if p.is_dir()]]:d.chmod(0o755)
                os.rename(tmp,dst)
            finally:
                if tmp.exists():shutil.rmtree(tmp)
        inputs(dst,spec['new'])
        tmp=BASE.parent/('.cashneuro-ops-daily-'+str(os.getpid()));tmp.symlink_to(dst)
        try:os.replace(tmp,LINK)
        finally:tmp.unlink(missing_ok=True)
        print('STAGING_DAILY_OPERATOR_INSTALLED',sha,flush=True)
if __name__=='__main__':
    try:install(sys.argv[1])
    except Exception as e:
        print('STOP',str(e) if isinstance(e,ValueError) and re.fullmatch('[A-Z_]+',str(e)) else 'OPERATOR_INSTALL_INCOMPLETE',file=sys.stderr);sys.exit(1)
