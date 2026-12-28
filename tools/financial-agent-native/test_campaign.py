import copy,json,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campaign as c
M=json.loads((Path(__file__).parent/'suites.json').read_text())
def case(name,n=1):return {'id':name,'turns':[{'text':name+str(k),'expect':'deposit_1326_zero_calls'} for k in range(n)]}
def state(cap='10.00'):return c.new_state('a'*40,'smoke-v1','sim',cap,1,['empty_workspace'],'b'*64,'c'*64)
class Fake:
    def __init__(self):self.st=None;self.sent=[];self.enter=[];self.obs={};self.headroom=100*c.ATOM;self.off=False;self.crash=False;self.window=False;self.bad=False
    def save(self,s):self.st=copy.deepcopy(s)
    def cancelled(self):return self.off
    def capacity(self,ds,*a):return self.headroom
    def prepare(self,j,picks):
        for ch in j['chats']:ch['epoch']='test'
    def publish(self,j):self.enter.append(j['run'])
    def send(self,j,ch,id,t):
        self.sent.append(id)
        if self.crash and not self.window:raise ValueError('SIM_INTERRUPTED')
        self.obs[id]={'id':id,'state':'reconciled','question':t['text'],'calculation':{'endingMinor':'0' if t['text'].startswith('wrong') else '132600'},'calls':0,'spentAtoms':'0','heldAtoms':'0'}
        if self.crash:raise ValueError('SIM_INTERRUPTED')
    def report(self,j):
        rs=[self.obs.get(id,dict(id=id,state='unseen')) for ch in j['chats'] for id in ch['ids']]
        return {'results':rs,'spentAtoms':'0','heldAtoms':'0','modelCalls':0,'projectSpentAtoms':'1' if self.bad else '0','projectHeldAtoms':'0'}
    def retire(self,j):pass
    def emit(self,r):pass
class Tests(unittest.TestCase):
    def go(self,st,ss,io):return c.execute(st,{'empty_workspace':ss},c.ATOM,io)
    def test_registered_matrix(self):
        for group,count,turns in [('datasets',10,14),('broad',18,28)]:
            v=M[group];self.assertEqual(set(v),{'credit_ledger','standard_ledger','empty_workspace','goal_history'});entries=sum(v.values(),[])
            self.assertEqual(len(set(x['id'] for x in entries)),count);self.assertEqual(sum(len(x['turns']) for x in entries),turns)
            for x in entries:
                for t in x['turns']:self.assertEqual(set(t),{'text','expect'})
    def test_functional_fail_is_not_global_stop(self):
        io=Fake();s=state();res=self.go(s,[case('wrong',2),case('ok')],io)
        self.assertEqual(res['scenarios'],{'wrong':'FAIL','ok':'PASS'});self.assertEqual(len(io.sent),2);self.assertIn('BLOCKED_DEPENDENCY',[v['status'] for v in s['jobs'][0]['turns'].values()])
    def test_unknown_is_not_resent(self):
        io=Fake();io.crash=True;s=state()
        with self.assertRaisesRegex(ValueError,'SIM_INTERRUPTED'):self.go(s,[case('ok')],io)
        io.crash=False
        with self.assertRaisesRegex(ValueError,'NO_RESEND'):self.go(io.st,[case('ok')],io)
        self.assertEqual(len(io.sent),1)
    def test_recover_after_response_was_saved(self):
        io=Fake();io.crash=io.window=True
        with self.assertRaisesRegex(ValueError,'SIM_INTERRUPTED'):self.go(state(),[case('ok')],io)
        io.crash=False;res=self.go(io.st,[case('ok')],io);self.assertEqual(res['scenarios'],{'ok':'PASS'});self.assertEqual(len(io.sent),1)
    def test_cap_immutable_and_no_padding(self):
        io=Fake();res=self.go(state('0.01'),[case('ok')],io);self.assertEqual(res['status'],'OWNER_CAP_REACHED_NO_NEW_DISPATCH');self.assertEqual(io.sent,[]);self.assertEqual(io.enter,[])
        io.headroom=1;res=self.go(state(),[case('ok')],io);self.assertEqual(res['status'],'ACCOUNT_CAPACITY_BLOCKED_NO_SEND');self.assertEqual(io.sent,[])
        for x in ['0','1e3','1.234','-2','inf','1000.01']:self.assertRaises(ValueError,c.atoms,x)
    def test_aggregate_mismatch_or_pause_never_sends(self):
        io=Fake();io.off=True;self.assertEqual(self.go(state(),[case('ok')],io)['status'],'CANCELLED_NO_NEW_DISPATCH');self.assertFalse(io.enter)
        io.off=False;io.bad=True
        with self.assertRaisesRegex(ValueError,'RECONCILIATION'):self.go(state(),[case('ok')],io)
        self.assertFalse(io.sent)
    def test_real_native_draft_checked_independently_before_root_publish(self):
        import subprocess, datetime as dt, uuid
        root=Path(__file__).resolve().parents[2];s=state('100');now=dt.datetime.now(dt.timezone.utc)
        iso=lambda t:t.isoformat(timespec='milliseconds').replace('+00:00','Z')
        start=iso(now-dt.timedelta(seconds=1));end=iso(now+dt.timedelta(hours=1))
        s.update(campaignId=str(uuid.uuid4()),campaignStartsAt=start,campaignExpiresAt=end,source='d'*64)
        owner='registered-synthetic';ds='empty_workspace';suite=M['datasets'][ds][:1]
        ch={'id':str(uuid.uuid4()),'epoch':str(uuid.uuid4()),'ids':[str(uuid.uuid4())]};j=dict(run=str(uuid.uuid4()),cases=[suite[0]['id']],chats=[ch],ds=ds,remainingCapRub='100')
        f=[owner,str(uuid.uuid4()),'3',0,None,'f'*64,'9'*64]
        price={'version':'synthetic-test','currency':'RUB','inputRubPerMillion':'15.86','outputRubPerMillion':'61'}
        bound={'modelVersion':'openai/gpt-oss-120b','inputTokens':131072,'outputTokens':2400}
        x=dict(package='smoke-v1',ids=j['cases'],slots=1,dataset=ds,chats=j['chats'],userId=owner,runId=j['run'],sha=s['sha'],source=s['source'],price=price,capRub='100',evidenceHash=s['evidence'],
            fixture=dict(generation=f[1],dataRevision=f[2],globalRevision=f[3],sealSha256=None,parentScope=f[5],budgetCohort=f[6]),campaignId=s['campaignId'],campaignCapRub='100',campaignStartsAt=start,campaignExpiresAt=end,startsAt=start,expiresAt=end)
        p=json.loads(subprocess.check_output(['node','--import','tsx','src/analyzer-native-agent-cli.ts','draft'],input=json.dumps(x).encode(),cwd=root/'apps/api'))
        import hashlib
        s['manifest']=hashlib.sha256((root/'tools/financial-agent-native/suites.json').read_bytes()).hexdigest()
        self.assertGreater(c.validate_root_plan(p,j,s,price,bound,suite,f,owner,now),0)
        for k,v in [('runId','bad'),('campaignCapRub','999'),('quoteAtoms','1'),('parentScope','1'*64),('manifestSha256','a'*64),('userId','wrong'),('dataset','credit_ledger'),('releaseSha','f'*40),('price',{**price,'outputRubPerMillion':'1'}),('unknown','new')]:
            with self.assertRaises((ValueError,TypeError)):c.validate_root_plan({**p,k:v},j,s,price,bound,suite,f,owner,now)
        with self.assertRaises(ValueError):c.validate_root_plan(p,j,s,price,bound,suite,f,owner,now+dt.timedelta(hours=3))
    def test_existing_systemd_dropin_profile_uses_actual_health_not_duplicate_env_variable(self):
        import types
        # Importing staging_owner outside the protected root path must refuse
        # root. The test only needs this method, not any live operator surface.
        import ast
        src=(Path(__file__).parent/'staging_owner.py').read_text();cls=next(n for n in ast.parse(src).body if isinstance(n,ast.ClassDef) and n.name=='Native')
        fn=next(n for n in cls.body if isinstance(n,ast.FunctionDef) and n.name=='resolve')
        ns={'need':c.need};exec(compile(ast.Module(body=[fn],type_ignores=[]),'<native-resolve-test>','exec'),ns)
        account={'dataSet':'empty_workspace','email':'fixture@example.test'};stub=types.SimpleNamespace(pf=types.SimpleNamespace(dataset_account=lambda ds:account),env={'APP_ENV':'staging'},nextAllVerified=True,accounts={},owners={},owner=lambda a:'synthetic')
        self.assertEqual(ns['resolve'](stub,'empty_workspace'),'synthetic');stub.nextAllVerified=False
        with self.assertRaisesRegex(ValueError,'NEXT_PROFILE'):ns['resolve'](stub,'empty_workspace')
    def test_sidecar_uses_only_effective_service_ids_and_the_active_code_group(self):
        import ast,types
        code=(Path(__file__).parent/'staging_owner.py').read_text();f=next(n for n in ast.parse(code).body if isinstance(n,ast.FunctionDef) and n.name=='sidecar_argv')
        import re,grp,pwd
        ns={'need':c.need,'re':re,'grp':grp,'pwd':pwd};exec(compile(ast.Module(body=[f],type_ignores=[]),'<sidecar-argv>','exec'),ns)
        users=lambda name:types.SimpleNamespace(pw_uid=922,pw_gid=923)
        def groups(name):return types.SimpleNamespace(gr_gid={'cashneuro-staging-code':812,'test-finance':923}[name],gr_name=name)
        bygid=lambda gid:groups('test-finance')
        p={'User':'finance-test','Group':'','SupplementaryGroups':'cashneuro-staging-code unused-group'}
        active={'Uid':'922 922 922 922','Gid':'923 923 923 923','Groups':'812 923 999'}
        def cmd(props=p,fields=active):return ns['sidecar_argv'](props,fields,users,groups,bygid)
        self.assertEqual(cmd()[:9],['/usr/sbin/runuser','-u','finance-test','-g','test-finance','-G','cashneuro-staging-code','--','/usr/bin/env'])
        self.assertNotIn('unused-group',cmd());self.assertNotIn('999',cmd());self.assertIn('-i',cmd())
        for props,fields in [({**p,'SupplementaryGroups':''},active),(p,{**active,'Groups':'999'}),(p,{**active,'Uid':'0 0 0 0'}),(p,{**active,'Gid':'1 1 1 1'})]:
            with self.assertRaises(ValueError):cmd(props,fields)
    def test_transient_operator_is_exactly_pinned_and_nonpaying(self):
        import hashlib
        root=Path(__file__).parent;script=(root/'installed-sidecar.sh').read_text();owner=(root/'staging_owner.py').read_text()
        self.assertIn('873d9b078d11d96f9d3924f3263a30e9474d8de57ac1f5e9dc2869fd9e38d38b',script) # frozen nonpaying 0eaab46 package
        self.assertIn("a.mode in ('preflight','prepare-fixtures') and not a.reviewed_free_public_search",owner)
        self.assertIn('test "$(git -C "$repo" rev-parse "$tool^")" = "$target"',script)
        for word in ('usermod ','systemctl restart','daemon-reload','offline start','chmod ','chown '):self.assertNotIn(word,script)
    def test_registered_empty_zone_package_has_separate_root_bound_lane(self):
        import hashlib
        root=Path(__file__).parent;script=(root/'bound-operator.sh').read_text();owner=(root/'staging_owner.py').read_text();zone=(root/'registered_empty_zone.mjs').read_bytes();h=hashlib.sha256()
        for name,data in [('staging_owner.py',owner.encode()),('registered_empty_zone.mjs',zone)]:
            v=hashlib.sha256(data);self.assertIn(v.hexdigest(),script);h.update(name.encode()+b'\0'+v.digest())
        self.assertIn(h.hexdigest(),script);self.assertIn("lane=='maintenance' and a.mode in ('fix-empty-zone','preflight','prepare-fixtures')",owner)
        self.assertIn("a.mode in ('preflight','prepare-fixtures') and not a.reviewed_free_public_search",owner)
    def test_operator_financial_path_matches_approved_installed_release(self):
        import ast,hashlib
        root=Path(__file__).parent
        self.assertEqual(hashlib.sha256((root/'campaign.py').read_bytes()).hexdigest(),'8b448a3da5a49abbbb45e9b6dab054c47d2f198f92282af4e96d95b2f197fb95')
        self.assertEqual(hashlib.sha256((root/'suites.json').read_bytes()).hexdigest(),'5c61b470cdce4f265d860953cda768397e40637720c586fe97c32cbcf131976e')
        code=(root/'staging_owner.py').read_text();cls=next(n for n in ast.parse(code).body if isinstance(n,ast.ClassDef) and n.name=='Native')
        control={n.name:hashlib.sha256(ast.get_source_segment(code,n).encode()).hexdigest() for n in cls.body if isinstance(n,ast.FunctionDef) and n.name in ('evidence','prepare','publish','send','report','retire','save','acquire')}
        self.assertEqual(control,{'evidence': '2aa0a3d87247ab30d4da15bc516c7049298d8dde46fa6eca730d61d4622917c4', 'acquire': '5c198662b1d526fa0c4ac8d9202b206856d5e6621e466c238e0d621e8a704d4b', 'save': 'a47eb86a17e4412ba583c0e1b3198bb9796cebe983102d4bf735d0a9e57b8e90', 'prepare': '8ec5522e102afe643ec24e74361ceedd178141344b71c31954ea512b8251b6dd', 'publish': '93ef398009ad2de612836944bcd1552238bc3b3a10a992329c1c256427c04ec7', 'send': '40698fbe89cfdcc80000cf0dff58eb4cabacc9c8602aa04c182c8abea06a61d2', 'report': 'd5ff122c07f9eef88b9b0064933bdb9f3de0781a726f255eec6645d01790c142', 'retire': '942fb265c3004e4d0703de4d5a1b69f3b18af629dbd90557d869f2b62f1d5b93'})
        tail=code.split("        need(evidence,'AGENT_EXACT_OFFLINE_GATE_REQUIRED');io.acquire()",1)[1]
        self.assertEqual(hashlib.sha256(tail.encode()).hexdigest(),'dcf9d5599e255de216943883cce4e74cd34b98e3faad1567c777be6c072af702')
    def test_maintenance_and_campaign_invocations_are_separate_and_an_explicit_cap_is_required(self):
        import os,tempfile,subprocess
        from pathlib import Path
        root=Path(__file__).resolve().parents[2];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD:'],cwd=root,text=True).strip()
        sh=str(root/'tools/financial-agent-native/bound-operator.sh')
        with tempfile.TemporaryDirectory() as td:
            b=Path(td);calls=b/'log'
            (b/'systemctl').write_text('#!/bin/sh\nprintf "%s\\n" /srv/cashneuro/staging/backend-releases/d3f123da38158294dc643ccf594a8d13f0f6b418/apps/api\n');(b/'systemctl').chmod(0o700)
            (b/'sudo').write_text('#!/bin/sh\nif [ "$3" = "-c" ]; then cat >/dev/null; echo install >> "$BOUND_TEST_LOG"; else printf "%s\\n" "$@" >> "$BOUND_TEST_LOG"; fi\n');(b/'sudo').chmod(0o700)
            env={**os.environ,'PATH':str(b)+':'+os.environ['PATH'],'BOUND_TEST_LOG':str(calls)}
            def run(args):return subprocess.run(['bash',sh,str(root),sha,tree,*args],env=env,capture_output=True,timeout=10)
            valid=['run','--package','smoke-v1','--trial','safe-fixture','--slots','3','--max-rub','25.50','--confirm','smoke-v1']
            for invalid in [valid[:-2],valid[:-4]+valid[-2:],valid+['--max-rub','500'],valid[:-1]+['advice-v1'],valid[:8]+['0']+valid[9:],['fix-empty-zone','--confirm','smoke-v1']]:
                self.assertNotEqual(run(invalid).returncode,0,invalid);self.assertFalse(calls.exists(),invalid)
            res=run(valid);self.assertEqual(res.returncode,0,res.stderr);out=calls.read_text();self.assertIn('/campaign/',out);self.assertIn('25.50',out);self.assertIn('safe-fixture',out)
            calls.unlink();res=run(['fix-empty-zone']);self.assertEqual(res.returncode,0,res.stderr);self.assertIn('/maintenance/',calls.read_text());self.assertNotIn('\nrun\n',calls.read_text())
if __name__=='__main__':unittest.main()
