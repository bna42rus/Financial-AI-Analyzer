import copy,importlib.util,json,os,unittest,uuid
from pathlib import Path
from unittest.mock import Mock,patch
P=Path(__file__).with_name('operator.py')
sp=importlib.util.spec_from_file_location('cn_dialogue',P);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m)

class Recovery(unittest.TestCase):
 def setUp(self):
    all=m.load_catalog(P.resolve().parents[2]);group=m.next_job(all,set(),100*10**9);run=str(uuid.uuid4());first=str(uuid.uuid4())
    self.run=run;self.first=first
    self.addCleanup(patch.stopall);patch.object(m,'REJECT_RUN_HASH',m.digest(run.encode())).start();patch.object(m,'REJECT_REQUEST_HASH',m.digest(first.encode())).start()
    ts=m.paired(group);names=[s['id']+'-t'+str(i).zfill(2) for s,i,t in ts];sc=[s['id'] for s in group];fx=group[0]['fixture'];ev='f'*64;src='e'*64
    dp={'version':'cashneuro-staging-acceptance-authorization/1','runId':run,'dataset':'empty_workspace','userId':'synthetic','sourceSha256':src,'quoteAtoms':str(14*m.PER_TURN),
       'requests':[{'id':first if i==0 else str(uuid.uuid4()),'questionSha256':m.digest_request(t['text'])} for i,(s,n,t) in enumerate(ts)]}
    desc={'version':'cashneuro-staging-acceptance-job/1','runId':run,'sha':m.SHA,'fixture':fx,'scenarios':sc,'evidenceSha256':ev,'corpus':'public_dev','fixtureSha256':m.PINS[fx]}
    self.journal=[{'version':'cashneuro-acceptance-journal/1','runId':run,'runnerSha':m.SHA,'deployedSha':m.SHA,'fixtureSha':m.PINS[fx],'evidenceSha':ev,'planned':names,'scenarios':sc},
       {'event':'request','case':names[0],'requestId':first},{'event':'runner_exit','outcome':'stopped'}]
    self.rows=[{'case':n,'runId':run,'status':'NOT_RUN','reason':'BATCH_INCOMPLETE'} for n in names]
    self.rows[0].update(requestId=first,status='BLOCKED',reason='REQUEST_OR_RECEIPT_INCOMPLETE')
    self.args=[dp,desc,self.journal,None,{'runId':run,'sha':m.SHA,'phase':'reconciliation_required','requests':14,'submitted':1},group,'synthetic',ev,src]
 def check(self,rows=None,args=None,extra=''):
    r=self.rows if rows is None else rows;x=list(self.args if args is None else args)
    x[3]=''.join('ACCEPTANCE_CASE '+json.dumps(v)+'\n' for v in r)+'ASSISTANT_TIMEZONE_REQUIRED\nCOST_DIAGNOSTIC_FAILED\n'+extra+'ACCEPTANCE_RELEASE_POSTCHECK '+m.SHA+'\nACCEPTANCE_RUNNER_EXIT 1\n'
    return m.verify_rejection(*x)
 def test_original_refusal_not_counted_as_financial_result(self):
    self.assertEqual(self.check(),[r['id'] for r in self.args[0]['requests']])
 def test_no_general_retry_permission(self):
    for idx,mut in [(0,lambda x:x.update(sourceSha256='other')),(1,lambda x:x.update(sha='older')),(2,lambda x:x.pop()),(2,lambda x:x.insert(1,x[1])),(4,lambda x:x.update(submitted=2)),(4,lambda x:x.update(phase='running')),(4,lambda x:x.update(billing={'spentAtoms':'1'}))]:
        a=copy.deepcopy(self.args);mut(a[idx])
        with self.assertRaises((ValueError,AssertionError)):self.check(args=a)
    for idx,patches in [(0,{'status':'PASS'}),(0,{'requestId':str(uuid.uuid4())}),(0,{'spentAtoms':'1'}),(1,{'status':'FAIL'}),(13,{'requestId':self.first})]:
        rows=copy.deepcopy(self.rows);rows[idx].update(patches)
        with self.assertRaises(ValueError):self.check(rows=rows)
    for line in ['AI_DELIVERY_UNKNOWN','STOP: UNKNOWN']:
        with self.assertRaises(ValueError):self.check(extra=line+'\n')
 def test_all_four_db_fences(self):
    for n in range(4):
        counts=[0]*4;counts[n]=1
        with patch.object(m,'sql',return_value=json.dumps(counts)):
            with self.assertRaisesRegex(ValueError,'OLD_ADMISSION_OR_COST_NOT_EMPTY'):m.empty_admission(None,self.check(),self.run)
 def test_wrong_owner_and_no_overwrite(self):
    pf=Mock();pf.active_sha.return_value=m.SHA;acc={'email':'first@example.test','password':'local-only'};pf.dataset_account.return_value=acc
    sess=Mock();sess.cookies={};w=Mock()
    with patch.object(m,'owner_for',return_value='other'),self.assertRaisesRegex(ValueError,'OWNER_CHANGED'):
        m.initialize_fixture_zone(pf,None,'empty_workspace','synthetic',sess,w)
    with patch.object(m,'owner_for',return_value='synthetic'),patch.object(m,'owner_zone',return_value='Asia/Tokyo'):
        self.assertEqual(m.initialize_fixture_zone(pf,None,'empty_workspace','synthetic',sess,w),'existing_preserved')
    w.assert_not_called();sess.request.assert_not_called()
    with patch.object(m,'owner_for',return_value='synthetic'),patch.object(m,'owner_zone',return_value=None):
        sess.request.side_effect=[{'status':'ok','profile':'finance','analyzerNext':'all-staging'},{'status':'authenticated'},{'email':'wrong@example.test','scope':'active','capabilities':['finance']}]
        with self.assertRaisesRegex(ValueError,'WRONG_SYNTHETIC_SESSION'):m.initialize_fixture_zone(pf,None,'empty_workspace','synthetic',sess,w)
    w.assert_not_called()
 def test_profile_allowlist_staging_only(self):
    pf=Mock();pf.active_sha.return_value='older'
    for ds in ('empty_workspace','unregistered'):
        with self.assertRaisesRegex(ValueError,'DATASET_OR_SHA'):m.initialize_fixture_zone(pf,None,ds,'x',Mock(),Mock())
 def test_complete_recovery_persists_archive_and_only_then_releases_old_job(self):
    import tempfile
    from contextlib import ExitStack
    from unittest.mock import call
    with tempfile.TemporaryDirectory() as td, ExitStack() as stack:
        root=Path(td);state=root/'campaign';jobs=root/'native';perm=root/'permit'
        run=self.run;first=self.first;dp,desc,journal,_,status,group,owner,_,src=self.args
        ev=m.digest(b'evidence');desc['evidenceSha256']=ev;journal[0]['evidenceSha']=ev
        for path in (state/run,jobs/run,perm):path.mkdir(parents=True)
        for obj,path in [(dp,state/run/'draft.json'),(dp,perm/('authorization-'+run+'.json')),(desc,state/run/('job-'+run+'.json')),(desc,jobs/run/'job.json'),(status,jobs/run/'status.json')]:path.write_text(json.dumps(obj))
        (jobs/run/'evidence.json').write_bytes(b'evidence')
        log=''.join('ACCEPTANCE_CASE '+json.dumps(v)+'\n' for v in self.rows)+'ASSISTANT_TIMEZONE_REQUIRED\nCOST_DIAGNOSTIC_FAILED\nACCEPTANCE_RELEASE_POSTCHECK '+m.SHA+'\nACCEPTANCE_RUNNER_EXIT 1\n'
        (jobs/run/'http.log').write_text(log)
        for key,value in dict(STATE=state,JOBS=jobs,PERMITS=perm,safe_file=lambda p,n=16_000_000:p.read_bytes(),read_worker_journal=lambda r:('\n'.join(map(json.dumps,journal))+'\n').encode(),command=lambda *x:b'inactive',show=lambda v:None).items():stack.enter_context(patch.object(m,key,value))
        st={'cap':100*10**9,'evidence':ev,'jobs':[{'run':run,'phase':'start_requested','quote':14*m.PER_TURN,'ids':desc['scenarios']}]}
        meta=state/'campaign.json';ctl=Mock()
        def pause(cmd):
            self.assertEqual(cmd,'paid pause '+run);(perm/('paused-'+run)).write_bytes(b'1\n');return {'phase':'paused'}
        ctl.root_request.side_effect=pause
        with patch.object(m,'empty_admission',side_effect=ValueError('CHARGE_PRESENT')):
            with self.assertRaisesRegex(ValueError,'CHARGE_PRESENT'):m.close_rejected_timezone(st,meta,ctl,None,group,owner,ev,src)
        ctl.root_request.assert_not_called();self.assertEqual(st['jobs'][0]['phase'],'start_requested')
        with patch.object(m,'empty_admission') as empty:
            m.close_rejected_timezone(st,meta,ctl,None,group,owner,ev,src)
            self.assertEqual(empty.call_count,2)
        st=json.loads(meta.read_text());self.assertEqual(st['jobs'][0]['phase'],'finished')
        self.assertEqual(m.state_summary(st),({},0,[]));self.assertEqual(st['jobs'][0]['result']['preclaimRejection']['request'],first)
        self.assertTrue((state/run/'closed-timezone-rejection.json').is_file());self.assertEqual((jobs/run/'http.log').read_text(),log)
if __name__=='__main__':unittest.main()
