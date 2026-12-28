"""No-argument, nonpaying preparation for the pinned, already deployed release.
The frozen app/operator/verifier and their permissions are left unchanged."""
import hashlib,importlib.util,json,os,re,stat,sys
from pathlib import Path
from types import SimpleNamespace
T='2a9d00e01c50099d00ce2c51ebf8e9db8603f7ca'
RELEASE=Path('/srv/cashneuro/staging/backend-releases')/T
PREFIX='tools/financial-agent-native/'
PINS={'campaign.py':'8e2ef59fcacab2784d7f175352f6b0869cc3f46172ec2225c8a1f1d72a9f6256','staging_owner.py':'b05c9db25887a439bf10044cfe97085f57ee444ac779c4af91e5c64e1adda012','targeted_owner.py':'377bc063807d05bc1f5963bf9fdd01ef4521b69294359b3d3554b7f93df2ea7b','target_gate.py':'a023848919049d107760cb14da66bd29741c0320ac965e4e6557b0774e7dd3ed','suites.json':'5c61b470cdce4f265d860953cda768397e40637720c586fe97c32cbcf131976e'}
def need(v,c):
 if not v:raise ValueError(c)
def secure(f):
 for p in [*reversed(f.parents),f]:
  s=p.lstat();need(s.st_uid==0 and not s.st_mode&0o022 and (stat.S_ISDIR(s.st_mode) if p!=f else stat.S_ISREG(s.st_mode) and s.st_nlink==1),'TARGET_REPAIR_PATH_UNTRUSTED')
def load(name,f):
 secure(f);sp=importlib.util.spec_from_file_location(name,f);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
def main():
 need(os.geteuid()==0 and len(sys.argv)==1,'TARGET_REPAIR_SCOPE_DENIED')
 me=Path(__file__);other=me.with_name('target_gate.py')
 need(re.fullmatch('/run/cashneuro-target-repair-[a-f0-9]{64}/repair_target.py',str(me)),'TARGET_REPAIR_PATH_UNTRUSTED')
 h=hashlib.sha256()
 for p in [me,other]:
  secure(p);h.update(p.name.encode()+b'\0'+hashlib.sha256(p.read_bytes()).digest())
 need(me.parent.name=='cashneuro-target-repair-'+h.hexdigest() and not me.parent.stat().st_mode&0o077,'TARGET_REPAIR_BUNDLE_CHANGED')
 root=RELEASE/PREFIX
 for k,expected in PINS.items():
  f=root/k;secure(f);need(hashlib.sha256(f.read_bytes()).hexdigest()==expected,'TARGET_INSTALLED_SOURCE_CHANGED')
 test=RELEASE/'apps/api/test/analyzer-next-http.test.ts';secure(test);need(hashlib.sha256(test.read_bytes()).hexdigest()=='5c0c3dcb5a9258b16dce79ec4de5ee7bfad89366befdb746c716c34ba84f9c96','TARGET_TEST_SOURCE_CHANGED')
 orig=load('installed_owner',root/'staging_owner.py');original_gate=orig.load(root/'target_gate.py');patched=load('pinned_probe',other)
 # Only replace execution of the private pg/node worker. The existing trusted
 # root verifier reads and checks the real full TAP before storing any proof.
 def checked_isolation(io):
  tap,p=patched.isolated(io);rows=original_gate.verify(tap,io.cases)
  need(p['rows']==rows and p['testLogSha256']==hashlib.sha256(tap).hexdigest(),'TARGET_REPAIR_OUTPUT_MISMATCH')
  return tap,p
 def loader(path):
  need(path==root/'target_gate.py','TARGET_UNREGISTERED_LOAD')
  return SimpleNamespace(verify=original_gate.verify,VERSION=original_gate.VERSION,isolated=checked_isolation)
 m=SimpleNamespace(**vars(orig));m.load=loader
 a=SimpleNamespace(sha=T,mode='prepare-fixtures',package='smoke-v1',trial='diag-smoke-01',slots=3,max_rub='100',reviewed_free_public_search=False)
 io=orig.load(root/'targeted_owner.py').adapter(m,a);io.active()
 marker=orig.STATE/'active-trial.json'
 need(not marker.exists() or json.loads(orig.read(marker)).get('closed') is True,'AGENT_OTHER_TRIAL_REQUIRES_RECONCILIATION')
 # Never call publish/send/renew/execute. These fixtures are already prepared.
 digest=io.evidence();io.active();ready=True
 for ds in orig.ALLOWED:
  v=io.inventory(ds);need(v.get('fixtureVerified') and v.get('capFits'),'TARGET_FIXTURE_NOT_READY');orig.show({'dataset':ds,'state':'ready','paidCalls':0})
 need(len(set(io.owners.values()))==4,'TARGET_OWNERS_NOT_DISTINCT')
 orig.show({'targetedVerified':True,'proofSha256':digest,'allDatasetsReady':ready,'fullOfflineNotRequested':True,'formalAcceptance':False,'paidCalls':0})
if __name__=='__main__':
 try:main()
 except Exception as e:
  v=str(e);print(json.dumps({'status':'STOP','code':v if re.fullmatch(r'(?:TARGET|AGENT|STAGING|PREFLIGHT)_[A-Z0-9_]{1,85}',v) else 'TARGET_REPAIR_'+type(e).__name__.upper(),'paidCalls':0}));sys.exit(2)
