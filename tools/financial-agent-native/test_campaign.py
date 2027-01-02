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
        price=dict(c.FLASH_PRICE)
        bound={'modelVersion':'deepseek-ai/DeepSeek-V4.1-Flash-1214','inputTokens':131072,'outputTokens':8192}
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
        root=Path(__file__).parent;script=(root/'bound-operator.sh').read_text();owner=__import__('subprocess').check_output(['git','show','113c8b8b9b5e54ec65b40204b69255aabc33d65f:tools/financial-agent-native/staging_owner.py'],cwd=root,text=True);zone=(root/'registered_empty_zone.mjs').read_bytes();h=hashlib.sha256()
        for name,data in [('staging_owner.py',owner.encode()),('registered_empty_zone.mjs',zone)]:
            v=hashlib.sha256(data);self.assertIn(v.hexdigest(),script);h.update(name.encode()+b'\0'+v.digest())
        self.assertIn(h.hexdigest(),script);self.assertIn("lane=='maintenance' and a.mode in ('fix-empty-zone','preflight','prepare-fixtures')",owner)
        self.assertIn("a.mode in ('preflight','prepare-fixtures') and not a.reviewed_free_public_search",owner)
    def test_operator_financial_path_matches_approved_installed_release(self):
        import ast,hashlib
        root=Path(__file__).parent
        old=__import__('subprocess').check_output(['git','show','10c0b702da6be83b495f2447fb10068408b53677:tools/financial-agent-native/campaign.py'],cwd=root)
        self.assertEqual(hashlib.sha256(old).hexdigest(),'8b448a3da5a49abbbb45e9b6dab054c47d2f198f92282af4e96d95b2f197fb95')
        state_machine=(root/'campaign.py').read_bytes().split(b'FLASH_PRICE=')[0]
        hook=b"(io.grade_response(s['id'],ix+1,t,obs) if st.get('trial') in ('diag-advice-04','diag-advice-05') and st['package']=='advice-v1' else grade(t,obs))"
        # Only focused-review grade propagation differs. Normalize the precise
        # audited grade hooks, not the network, money, permit or journal path.
        addition23=b"('diag-recipe-22','recipe-v1'),('diag-matrix-23','matrix-v1')"
        self.assertEqual(state_machine.count(addition23),2)
        state_machine=state_machine.replace(addition23,b"('diag-recipe-22','recipe-v1')")
        addition22=b"('diag-format-21','format-v1'),('diag-recipe-22','recipe-v1')"
        self.assertEqual(state_machine.count(addition22),2)
        state_machine=state_machine.replace(addition22,b"('diag-format-21','format-v1')")
        addition21=b"('diag-choice-20','choice-v1'),('diag-format-21','format-v1')"
        self.assertEqual(state_machine.count(addition21),2)
        state_machine=state_machine.replace(addition21,b"('diag-choice-20','choice-v1')")
        addition20=b"('diag-audit-19','audit-v1'),('diag-choice-20','choice-v1')"
        self.assertEqual(state_machine.count(addition20),2)
        state_machine=state_machine.replace(addition20,b"('diag-audit-19','audit-v1')")
        addition19=b"('diag-prism-18','prism-v1'),('diag-audit-19','audit-v1')"
        self.assertEqual(state_machine.count(addition19),2)
        state_machine=state_machine.replace(addition19,b"('diag-prism-18','prism-v1')")
        addition18=b"('diag-atlas-17','atlas-v1'),('diag-prism-18','prism-v1')"
        self.assertEqual(state_machine.count(addition18),2)
        state_machine=state_machine.replace(addition18,b"('diag-atlas-17','atlas-v1')")
        addition17=b"('diag-calendar-16','calendar-v1'),('diag-atlas-17','atlas-v1')"
        self.assertEqual(state_machine.count(addition17),2)
        state_machine=state_machine.replace(addition17,b"('diag-calendar-16','calendar-v1')")
        addition16=b"('diag-scope-15','scope-v1'),('diag-calendar-16','calendar-v1')"
        self.assertEqual(state_machine.count(addition16),2)
        state_machine=state_machine.replace(addition16,b"('diag-scope-15','scope-v1')")
        addition15=b"('diag-typed-14b','typed-v1'),('diag-scope-15','scope-v1')"
        self.assertEqual(state_machine.count(addition15),2)
        state_machine=state_machine.replace(addition15,b"('diag-typed-14b','typed-v1')")
        addition14=b"('diag-memory-13','memory-v1'),('diag-typed-14b','typed-v1')"
        self.assertEqual(state_machine.count(addition14),2)
        state_machine=state_machine.replace(addition14,b"('diag-memory-13','memory-v1')")
        addition13=b"('diag-context-12','context-v1'),('diag-memory-13','memory-v1')"
        self.assertEqual(state_machine.count(addition13),2)
        state_machine=state_machine.replace(addition13,b"('diag-context-12','context-v1')")
        addition12=b"('diag-independent-11','independent-v1'),('diag-context-12','context-v1')"
        self.assertEqual(state_machine.count(addition12),2)
        state_machine=state_machine.replace(addition12,b"('diag-independent-11','independent-v1')")
        addition11=b"('diag-evidence-10','evidence-v1'),('diag-independent-11','independent-v1')"
        self.assertEqual(state_machine.count(addition11),2)
        state_machine=state_machine.replace(addition11,b"('diag-evidence-10','evidence-v1')")
        addition10=b"('diag-authority-09','authority-v1'),('diag-evidence-10','evidence-v1')"
        self.assertEqual(state_machine.count(addition10),2)
        state_machine=state_machine.replace(addition10,b"('diag-authority-09','authority-v1')")
        addition=b"('diag-route-08','route-v1'),('diag-authority-09','authority-v1')"
        self.assertEqual(state_machine.count(addition),2)
        state_machine=state_machine.replace(addition,b"('diag-route-08','route-v1')")
        state_machine=state_machine.replace(b"in (('diag-advice-06','advice-v1'),('diag-field-07','field-v1'),('diag-route-08','route-v1'))",b"in (('diag-advice-06','advice-v1'),('diag-field-07','field-v1'))").replace(b"(st.get('trial'),st['package'])in (('diag-field-07','field-v1'),('diag-route-08','route-v1')) else grade",b"(st.get('trial'),st['package'])==('diag-field-07','field-v1') else grade")
        state_machine=state_machine.replace(b"in (('diag-advice-06','advice-v1'),('diag-field-07','field-v1'))",b"==('diag-advice-06','advice-v1')").replace(b" or (st.get('trial'),st['package'])==('diag-field-07','field-v1') else grade",b" else grade")
        replacements=[
          (b"    usable=('PASS','REVIEW') if (st.get('trial'),st.get('package'))==('diag-advice-06','advice-v1') else ('PASS',)\n",b''),
          (b"if st.get('trial') in ('diag-advice-04','diag-advice-05','diag-advice-06')",b"if st.get('trial') in ('diag-advice-04','diag-advice-05')"),
          (b"in (*usable,'FAIL','BLOCKED_DEPENDENCY')",b"in ('PASS','FAIL','BLOCKED_DEPENDENCY')"),
          (b"failed|=entry['status'] not in usable",b"failed|=entry['status']!='PASS'"),(b"failed=result['status'] not in usable",b"failed=result['status']!='PASS'"),
          (b"for s,chat in zip(picks,j['chats'],strict=True):\n            grades=[j['turns'][r]['status'] for r in chat['ids']];st['closed'][s['id']]='PASS' if all(g=='PASS' for g in grades) else 'REVIEW' if 'REVIEW' in usable and all(g in usable for g in grades) else 'FAIL'",b"for s,chat in zip(picks,j['chats'],strict=True):st['closed'][s['id']]='PASS' if all(j['turns'][r]['status']=='PASS' for r in chat['ids']) else 'FAIL'")]
        for current,original in replacements:
            self.assertEqual(state_machine.count(current),1);state_machine=state_machine.replace(current,original)
        self.assertEqual(state_machine.count(hook),1)
        self.assertEqual(state_machine.replace(hook,b'grade(t,obs)'),old.split(b'def validate_root_plan')[0])
        self.assertEqual(hashlib.sha256((root/'suites.json').read_bytes()).hexdigest(),'5c61b470cdce4f265d860953cda768397e40637720c586fe97c32cbcf131976e')
        code=(root/'staging_owner.py').read_text();cls=next(n for n in ast.parse(code).body if isinstance(n,ast.ClassDef) and n.name=='Native')
        control={n.name:hashlib.sha256(ast.get_source_segment(code,n).encode()).hexdigest() for n in cls.body if isinstance(n,ast.FunctionDef) and n.name in ('evidence','prepare','publish','send','report','retire','save','acquire')}
        self.assertEqual(control,{'evidence': '2aa0a3d87247ab30d4da15bc516c7049298d8dde46fa6eca730d61d4622917c4', 'acquire': '5c198662b1d526fa0c4ac8d9202b206856d5e6621e466c238e0d621e8a704d4b', 'save': 'a47eb86a17e4412ba583c0e1b3198bb9796cebe983102d4bf735d0a9e57b8e90', 'prepare': '8ec5522e102afe643ec24e74361ceedd178141344b71c31954ea512b8251b6dd', 'publish': '93ef398009ad2de612836944bcd1552238bc3b3a10a992329c1c256427c04ec7', 'send': '40698fbe89cfdcc80000cf0dff58eb4cabacc9c8602aa04c182c8abea06a61d2', 'report': 'd5ff122c07f9eef88b9b0064933bdb9f3de0781a726f255eec6645d01790c142', 'retire': '942fb265c3004e4d0703de4d5a1b69f3b18af629dbd90557d869f2b62f1d5b93'})
        tail=code.split("        need(evidence,'AGENT_EXACT_OFFLINE_GATE_REQUIRED');io.acquire()",1)[1]
        tail=tail.partition("if __name__=='__main__':")[0]
        # Only the explicit, exact owner handover and its prebound UUID differ.
        # Keep the original SHA assertion for the rest of the paid path.
        hook="if a.retain_prior_unknown:load(q.with_name('retained_liability.py')).handover(sys.modules[__name__],io,marker,False)\n        elif marker.exists():"
        binding="campaignId=getattr(io,'retainedCampaign',None) or str(uuid.uuid4())"
        self.assertEqual(tail.count(hook),1);self.assertEqual(tail.count(binding),1)
        tail=tail.replace(hook,"if marker.exists():").replace(binding,"campaignId=str(uuid.uuid4())")
        self.assertEqual(hashlib.sha256(tail.encode()).hexdigest(),'4fe8c1e96a2c35edeb7c84021bb3917d80adcdfbf3511a9a8faffed05d7c8e08')
    def test_maintenance_and_campaign_invocations_are_separate_and_an_explicit_cap_is_required(self):
        import os,tempfile,subprocess
        from pathlib import Path
        root=Path(__file__).resolve().parents[2];sha='113c8b8b9b5e54ec65b40204b69255aabc33d65f';tree=subprocess.check_output(['git','rev-parse',sha+':'],cwd=root,text=True).strip()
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
    def test_operator_python_has_no_unresolved_global_references(self):
        # Validate all branches, including root-only cancel and new UUID setup;
        # parse/compile alone does not reject a missing Python import.
        import symtable,builtins
        src=(Path(__file__).parent/'staging_owner.py').read_text();root=symtable.symtable(src,'staging_owner.py','exec')
        known={x.get_name() for x in root.get_symbols() if x.is_assigned() or x.is_imported()}|set(dir(builtins))|{'__name__','__file__'}
        def visit(t):
            for x in t.get_symbols():
                if x.is_referenced() and x.is_global():self.assertIn(x.get_name(),known,(t.get_name(),x.get_name()))
            for child in t.get_children():visit(child)
        visit(root)
    def test_first_owner_cli_main_persists_then_resumes_same_trial_and_cancels(self):
        # Run the *whole actual main*, not just campaign.execute: new ledger,
        # exact evidence, inventory, UUID allocation, durable writes, real CLI
        # quote & draft and independent validation, fsynced sends, status,
        # second invocation & cancellation. External service/DB are doubles.
        import os,tempfile,io,contextlib,types,importlib.util,subprocess,hashlib,uuid
        from unittest.mock import patch
        pkg=Path(__file__).resolve().parent
        sp=importlib.util.spec_from_file_location('cashneuro_test_owner',pkg/'staging_owner.py');m=importlib.util.module_from_spec(sp)
        with patch.object(os,'geteuid',return_value=65534):sp.loader.exec_module(m)
        self.assertEqual(m.getcode(NameError("private account details")),'AGENT_OPERATOR_SYMBOL_UNDEFINED')
        self.assertEqual(m.getcode(KeyError('SOME_PRIVATE_VALUE')),'AGENT_OPERATOR_MISSING_FIELD')
        self.assertNotIn('private',json.dumps(m.diagnostic(ValueError('postgres://private:password@db/'))))
        with tempfile.TemporaryDirectory() as td, contextlib.ExitStack() as stack:
            base=Path(td);perm=base/'perm';perm.mkdir();statepath=base/'state';target=m.HOTFIX_TARGET
            scope='native-smoke-01';calls={};payloads={};goodgate=[False];gen={d:str(uuid.uuid4()) for d in m.ALLOWED}
            cli=['node','--import','tsx','src/analyzer-native-agent-cli.ts']
            def node(mode,body):
                return json.loads(subprocess.check_output([*cli,mode],input=json.dumps({**body,'package':'smoke-v1'}).encode(),cwd=pkg.parents[1]/'apps/api'))
            meta=node('manifest',{});digest=meta['manifestSha256']
            class Native(m.Native):
                def __init__(self,a):
                    self.a=a;self.file=statepath/target/a.package/a.trial/'campaign.json';self.state=None;self.cases=M['datasets'];self.meta=meta;self.unit=meta['bound'];self.cookies={};self.owners={};self.snap={};self.webDigest=None
                    self.source='e'*64;self.price=dict(c.FLASH_PRICE)
                def active(self):pass
                def evidence(self,preferred=None):
                    c.need(goodgate[0] and preferred in (None,'b'*64),'AGENT_EXACT_OFFLINE_GATE_REQUIRED');return 'b'*64
                def inventory(self,ds,**scope):
                    self.owners[ds]='synthetic-'+ds;v=dict(generation=gen[ds],dataRevision='1',globalRevision=0,sealSha256=None if ds=='empty_workspace' else '1'*64,parentScope='2'*64,budgetCohort='3'*64,availableAtoms=str(100*c.ATOM))
                    self.snap[ds]=v;return v
                def node(self,mode,obj):return node(mode,obj)
                def http(self,j,path,body):
                    if path=='/finance/analyzer-chat':return {'id':body['id'],'chatEpoch':str(uuid.uuid4())}
                    assert path=='/finance/analyzer-task'
                    saved=json.loads(self.file.read_bytes());rid=body['id']
                    assert any(job['turns'].get(rid)=={'status':'send_requested'} for job in saved['jobs'])
                    assert (perm/('agent-authorization-'+j['run']+'.json')).is_file() and not (perm/('paused-'+j['run'])).exists()
                    assert rid not in calls
                    calls[rid]=1;payloads[rid]=body
                    return {'status':'synthetic'}
                def report(self,j):
                    rows=[]
                    for ch in j['chats']:
                        for rid in ch['ids']:
                            if rid not in calls:rows.append({'id':rid,'state':'unseen'});continue
                            rows.append(dict(id=rid,state='reconciled',question=payloads[rid]['text'],calculation={'endingMinor':'132600'},answer='synthetic local response',calls=0,spentAtoms='0',inputTokens=0,outputTokens=0,runtimeMs=0))
                    return dict(results=rows,modelCalls=0,spentAtoms='0',heldAtoms='0',projectSpentAtoms='0',projectHeldAtoms='0')
                def stop(self):
                    if hasattr(self,'lock'):os.close(self.lock)
            def tmpguard(path,directory=False):
                assert path==base or base in path.parents
                assert (path.is_dir() if directory else path.is_file()) and not path.is_symlink()
                return path
            for key,v in {'STATE':statepath,'PERMITS':perm,'Native':Native,'installed':True,'q':Path('/usr/local/lib/example/campaign')/('1'*64)/'staging_owner.py','safe':tmpguard}.items():stack.enter_context(patch.object(m,key,v))
            stack.enter_context(patch.object(os,'geteuid',return_value=0))
            file=statepath/target/'smoke-v1'/scope/'campaign.json'
            def invoke(mode,cap='100'):
                args=['owner',mode,target,'--package','smoke-v1','--trial',scope,'--slots','3','--max-rub',cap]+(['--confirm','smoke-v1'] if mode!='status' else [])
                out=io.StringIO()
                with patch.object(sys,'argv',args),contextlib.redirect_stdout(out):
                    code=0
                    try:m.main()
                    except SystemExit as x:code=x.code
                return code,[json.loads(line) for line in out.getvalue().splitlines()]
            with self.assertRaisesRegex(ValueError,'EXACT_OFFLINE_GATE'):invoke('run')
            self.assertFalse(file.exists());self.assertEqual(calls,{});self.assertEqual(list(perm.iterdir()),[])
            goodgate[0]=True
            code,lines=invoke('run');self.assertEqual(code,3) # deliberately ordinary failed answers; all four dataset groups still exercised
            self.assertEqual(lines[-1]['status'],'FINISHED');s=json.loads(file.read_bytes());self.assertEqual(str(uuid.UUID(s['campaignId'])),s['campaignId'])
            self.assertEqual(len(s['closed']),10);self.assertEqual(len(s['jobs']),4);self.assertIn('PASS',s['closed'].values());self.assertIn('FAIL',s['closed'].values())
            before=dict(calls);self.assertGreater(len(before),0);self.assertEqual(lines[-1]['modelCallsReconciled'],0)
            code,ls=invoke('status');self.assertEqual(code,0);self.assertTrue(ls[-1]['reconciled'])
            code,ls=invoke('run');self.assertEqual(code,3);self.assertEqual(ls[-1]['status'],'FINISHED');self.assertEqual(before,calls)
            with self.assertRaisesRegex(ValueError,'FROZEN_CAMPAIGN'):invoke('run','99')
            code,ls=invoke('cancel');self.assertEqual(code,0);self.assertEqual(ls[-1]['status'],'CANCELLED_NO_NEW_DISPATCH');self.assertEqual(before,calls)
            with self.assertRaisesRegex(ValueError,'CAMPAIGN_CANCELLED'):invoke('run')
    def test_separate_quality_grade_does_not_inherit_questionmark_pass(self):
        import runpy
        assess=runpy.run_path(str(Path(__file__).parent/'quality-report.py'))['assess']
        t={'status':'PASS','observed':{'state':'reconciled','answer':'Сколько денег?','advice':{'status':'clarify','blocks':[{'kind':'conclusion','text':'Сколько денег?'}]},'calls':1}}
        self.assertIn('useful_before_question',assess('liquidity',1,t));self.assertEqual(t['status'],'PASS')
        exact={'status':'PASS','observed':{'state':'reconciled','answer':'2400 ₽','calls':0,'analysis':{'value':'240000'},'exactLabels':[1],'foodCategoryVerified':True,'query':{'filter':{'bankId':'tbank','amountFrom':'100001','from':'2026-10-01','through':'2026-10-31'}}}}
        self.assertEqual(assess('recorded-expense',1,exact),[]);exact['observed']['exactLabels']=[1,2];self.assertIn('exact_selection',assess('recorded-expense',1,exact))
    def test_targeted_proof_requires_all_registered_turns_exact_tap_and_no_fail_skip_or_fake_total(self):
        import target_gate as g,hashlib
        rows=[[d,c['id'],i+1,hashlib.sha256(t['text'].encode()).hexdigest()] for d in g.DS for c in M['datasets'][d] for i,t in enumerate(c['turns'])]
        lines=['TAP version 13',*['# AGENT_TARGETED_ROW '+json.dumps(r) for r in rows],*['ok '+str(i+1)+' - '+s for i,s in enumerate(g.NAMES)],'1..5','# tests 5','# pass 5','# fail 0','# cancelled 0','# skipped 0','# todo 0']
        tap='\n'.join(lines).encode();self.assertEqual(g.verify(tap,M['datasets']),rows)
        for broken in [tap.replace(b'AGENT_TARGETED_ROW',b'skipped',1),tap.replace(b'ok 3',b'not ok 3'),tap.replace(b'# skipped 0',b'# skipped 1'),tap.replace(b'# tests 5',b'# tests 2220'),tap+b'\n# pass 5',tap+b'\nBail out!']:
            with self.assertRaises(ValueError):g.verify(broken,M['datasets'])
    def test_docker_path_requires_absence_or_immutable_nonwritable_mask_mount(self):
        import stat,types,target_gate as g
        s=types.SimpleNamespace(st_uid=0,st_mode=stat.S_IFSOCK)
        self.assertTrue(g.masked_socket(s,False,True))
        for st,w,m in [(s,True,True),(s,False,False),(types.SimpleNamespace(st_uid=1,st_mode=stat.S_IFSOCK),False,True),(types.SimpleNamespace(st_uid=0,st_mode=stat.S_IFSOCK|0o660),False,True),(types.SimpleNamespace(st_uid=0,st_mode=stat.S_IFLNK),False,True)]:self.assertFalse(g.masked_socket(st,w,m))
    def test_repair_preserves_verifier_and_worker_isolation_and_never_issues_permits(self):
        import subprocess,hashlib,ast
        pkg=Path(__file__).parent;wrapper=(pkg/'repair-installed-target.sh').read_text();driver=(pkg/'repair_target.py').read_text()
        old=subprocess.check_output(['git','show','2a9d00e01c50099d00ce2c51ebf8e9db8603f7ca:tools/financial-agent-native/target_gate.py'],cwd=pkg,text=True);new=(pkg/'target_gate.py').read_text()
        sig=lambda s,name:next(ast.get_source_segment(s,x) for x in ast.parse(s).body if isinstance(x,ast.FunctionDef) and x.name==name)
        self.assertEqual(sig(new,'verify'),sig(old,'verify'))
        self.assertEqual(next(x for x in old.splitlines() if ' props=' in x),next(x for x in new.splitlines() if ' props=' in x))
        h=hashlib.sha256()
        for n in ('repair_target.py','target_gate.py'):
            d=hashlib.sha256((pkg/n).read_bytes());h.update(n.encode()+bytes([0])+d.digest());self.assertIn(d.hexdigest(),wrapper)
        self.assertIn(h.hexdigest(),wrapper);self.assertIn('original_gate.verify(tap,io.cases)',driver)
        for fn in ('publish','send','execute','renew','retire'):self.assertFalse(any(isinstance(n,ast.Call) and isinstance(n.func,ast.Attribute) and n.func.attr==fn for n in ast.walk(ast.parse(driver))))
if __name__=='__main__':unittest.main()
