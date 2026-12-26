"""One already billed received invalid plan is an observed FAIL, never a PASS."""
import copy, importlib.util,json,unittest,uuid
from pathlib import Path
from unittest.mock import patch,Mock
import test_operator
class Settlement(unittest.TestCase):
 def setUp(self):
    self.h=test_operator.Tests();self.h.setUp()
    self.m=m=test_operator.m;args=self.h.case_input(True);rid=args[2]['requests'][0]['id'];row=args[7][0];r=args[6][rid]
    row.update(status='FAIL',code='PROVIDER_REPLY_INVALID',actualStatus='failed',actualRoute='unclassified',failureClass='OUTCOME_MISMATCH',calls=1,inputTokens=500,outputTokens=50,spentAtoms='10980000',failedAssertions=[{'check':'kind','path':'answer.calculation.kind','op':'eq'}])
    args[5]['rows'][0].update(actualRoute='unclassified');args[5]['measurements'].update(finalCalls=1,finalSpentAtoms='10980000')
    r.update(result={'status':'failed','code':'PROVIDER_REPLY_INVALID','replayed':False},calls=[{'phase':'understand','state':'received','value':{'intent':{'steps':[]},'relevance':'financial'}}])
    args[8].append(dict(owner='synth',request=rid,step='assistant_0',state='settled',model=m.MODEL,reported=m.MODEL,version='cloud-261015-oss120',input=500,output=50,reserved=str(m.EACH),spent='10980000'))
    self.args=args;self.rid=rid
 def test_confirmed_cost_archived_with_unchanged_failure_and_original_route(self):
    r=self.m.analyze_job(*self.args);self.assertEqual((r['closed'],r['calls'],r['spentAtoms']),({'scenario-one':'FAIL'},1,10980000))
    self.assertEqual((r['turns'][0]['diagnosticClassification'],r['turns'][0]['observedRoute']),('RECEIVED_INVALID_PLAN_SETTLED','unclassified'))
    self.assertTrue(r['turns'][0]['failedAssertions']);self.assertEqual(r['turns'][1]['status'],'BLOCKED_DEPENDENCY')
    self.assertEqual([s['id'] for s in self.m.next_job(self.args[0],r['closed'],10**11-r['spentAtoms'])],['scenario-two'])
 def test_wrong_owner_unknown_delivery_and_unknown_cost_still_stop(self):
    for change in (lambda a:a[8][0].update(state='unknown'),lambda a:a[8][0].update(owner='other'),lambda a:a[7][0].update(heldAtoms='1'),lambda a:a[6][self.rid]['calls'][0].update(state='sent'),lambda a:a[6][self.rid]['calls'][0].update(phase='check_changes'),lambda a:a[7][0].update(code='SOME_OTHER_CODE'),lambda a:a[6][self.rid]['result'].update(status='completed'),lambda a:a[7][0].update(billingChecked=False),lambda a:a[7][0].update(replayed=True),lambda a:a[8][0].update(spent='0'),lambda a:a[7][0].update(status='PASS'),lambda a:a[6][self.rid].update(project='another'),lambda a:a[5]['measurements'].update(finalCalls=0)):
        a=copy.deepcopy(self.args);change(a)
        with self.assertRaises((ValueError,KeyError)):self.m.analyze_job(*a)
 def test_recorded_scenario_coverage_is_labelled_and_not_recounted(self):
    m=self.m;st={'cap':10**11,'previousSettledAtoms':m.CARRY_ATOMS,'coveredOnPreviousRelease':sorted(m.PRIOR_OK),'jobs':[]};v=m.status(st,self.h.catalog)
    self.assertEqual((v['scenariosPassed'],v['currentReleaseScenariosPassed'],v['attemptedTurns'],len(v['notRunScenarios'])),(5,0,0,35));self.assertEqual(v['settledRubReconciled'],'2.00472962')
    self.assertFalse(any(c['id'] in m.PRIOR_OK for c in m.next_job(self.h.catalog,m.state_summary(st)[0],10**11-m.CARRY_ATOMS)))
class Reconciliation(unittest.TestCase):
 def test_original_journal_shape(self):
    p=Path(__file__).with_name('retire-prior.py');sp=importlib.util.spec_from_file_location('r',p);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);run=str(uuid.uuid4());sha='a'*40
    a,b,c=['variant-t0'+str(i) for i in [1,2,3]];sc=['variant'];r1,r2=str(uuid.uuid4()),str(uuid.uuid4())
    rows=[dict(case=a,requestId=r1,status='PASS'),dict(case=b,requestId=r2,status='FAIL'),dict(case=c,status='NOT_RUN')]
    events=[dict(version='cashneuro-acceptance-journal/1',runId=run,runnerSha=sha,deployedSha=sha,fixtureSha='f',evidenceSha='e',planned=[a,b,c],scenarios=sc)]
    for row in rows[:2]:
        base={k:row[k] for k in ['case','requestId']};events.extend([dict(event='request',**base),dict(event='result',status=row['status'],**base)])
    events.append(dict(event='runner_exit',outcome='stopped'));h=Mock();h.read_worker_journal.return_value=b''.join((json.dumps(x)+'\n').encode() for x in events)
    m.exact_journal(h,run,sha,'f','e',sc,[a,b,c],rows)
    rows[0]['requestId']=r2
    with self.assertRaisesRegex(ValueError,'NATIVE_JOURNAL_CHANGED'):m.exact_journal(h,run,sha,'f','e',sc,[a,b,c],rows)
class Transfer(unittest.TestCase):
 def test_chain_replays_all_old_billing_and_requires_closed_permit(self):
    import tempfile,hashlib
    from test_operator import m
    self.addCleanup(patch.stopall);root=Path(self.enterContext(tempfile.TemporaryDirectory()));new=root/m.SHA;old=root/m.PREVIOUS_SHA;new.mkdir();old.mkdir()
    d=lambda x:json.dumps(x,sort_keys=True).encode()+b'\n'
    perms=root/'perms';jobs=root/'jobs';perms.mkdir();jobs.mkdir()
    for k,path in [('STATE',new),('JOBS',jobs),('PERMITS',perms)]:patch.object(m,k,path).start()
    patch.object(m,'safe_file',side_effect=lambda p,*a:p.read_bytes()).start()
    first={'base'};patch.object(m,'initial_transfer',side_effect=lambda *_:('f'*64,1064352400,set(first))).start()
    phases=['finished','start_requested'];js=[];archives=[];bills={};owner='synth';fx=list(sorted(m.PRIOR_OK));ids=['a','b'];cases=[dict(id=c,dataset='empty_workspace') for c in fx+ids]
    for i,phase in enumerate(phases):
        run=str(uuid.uuid4());(old/run).mkdir();folder=jobs/run;folder.mkdir()
        dp=dict(userId=owner,runId=run,requests=[dict(id=str(uuid.uuid4()))]);(old/run/'draft.json').write_bytes(d(dp));(perms/('authorization-'+run+'.json')).write_bytes(d(dp));(perms/('paused-'+run)).write_bytes(b'1\n')
        native=b'log'+str(i).encode();(folder/'http.log').write_bytes(native);val=281844400 if not i else 658532820;bills[run]=val
        result=dict(closed={**{c:'PASS' for c in (fx[:3] if not i else fx[3:])},ids[i]:'FAIL'},nativeLogSha256=m.digest(native),spentAtoms=val)
        j=dict(ids=[(fx[:3] if not i else fx[3:])[0]],run=run,phase=phase)
        if i:
            archives.append(d(result));(old/run/'verified-received-failure.json').write_bytes(archives[0])
        else:j['result']=result
        js.append(j)
    evidence=b'evidence';(old/'offline.json').write_bytes(evidence);st=dict(jobs=js,sha=m.PREVIOUS_SHA,cap=100*10**9,previousSettledAtoms=1064352400,transfer='f'*64,evidence=m.digest(evidence),manifest=m.MANIFEST)
    (old/'campaign.json').write_bytes(d(st));v=dict(version='cashneuro-comparison-transfer/1',manifest=m.MANIFEST,oldSha=m.PREVIOUS_SHA,nextSha=m.SHA,firstTransfer=st['transfer'],heldAtoms=0,campaignSha256=m.digest(d(st)),evidenceSha256=st['evidence'],covered=fx,spentAtoms=2004729620,releaseSpentAtoms=940377220,reconciledRun=js[-1]['run'],archiveSha256=m.digest(archives[0]))
    dest=old/('retired-for-'+m.SHA+'.json');dest.write_bytes(d(v))
    patch.object(m,'bill_rows',side_effect=lambda db,run:bills[run]).start();patch.object(m,'safe_cost',side_effect=lambda b,*a:b).start()
    call=lambda:m.carried_budget(None,{'empty_workspace':owner},cases)
    self.assertEqual(call()[1],2004729620);self.assertEqual(len(call()[2]),3)
    v['covered']=[];dest.write_bytes(d(v))
    with self.assertRaisesRegex(ValueError,'COUNT_OR_COST'):call()
    v['covered']=fx;dest.write_bytes(d(v));bills[js[-1]['run']]+=1
    with self.assertRaisesRegex(ValueError,'NATIVE_RESULT_CHANGED'):call()
    bills[js[-1]['run']]-=1;(perms/('paused-'+js[-1]['run'])).write_bytes(b'0\n')
    with self.assertRaisesRegex(ValueError,'PERMIT_CHANGED'):call()
class WholeRetirement(unittest.TestCase):
 def setUp(self):
    import tempfile,contextlib
    from test_operator import m
    rfile=Path(__file__).with_name('retire-prior.py');sp=importlib.util.spec_from_file_location('rr',rfile);self.r=rr=importlib.util.module_from_spec(sp);sp.loader.exec_module(rr)
    z=self.enterContext(tempfile.TemporaryDirectory());root=Path(z);self.m=old=Mock();self.new=m
    old.ROOT=Path(__file__).resolve().parents[2];cases=m.load_catalog(old.ROOT);old.load_catalog.return_value=cases
    old.SHA=rr.OLD;old.PINS=m.PINS;old.MANIFEST=m.MANIFEST;old.as_text=m.as_text
    old.STATE=root/'state';old.JOBS=root/'jobs';old.PERMITS=root/'permits';old.OPS=root/'ops'
    for p in (old.STATE,old.JOBS,old.PERMITS):p.mkdir()
    old.safe_file=lambda p,*_:p.read_bytes();old.digest=m.digest;old.rub=m.rub;old.atomic_json=m.atomic_json
    ctl=Mock();pf=Mock();old.environment.return_value=ctl,pf,Mock(),{'sourceSha256':'a'*64};pf.dataset_account.side_effect=lambda ds:ds;old.owner_for.side_effect=lambda _,a:a
    old.native.return_value.lock=contextlib.nullcontext;old.command.return_value=b'failed'
    old.carried_budget.side_effect=lambda *args:('a'*64,1064352400,set());old.values=m.values
    ids=['open-concept-pending-loan','goal-role-disambiguation','alternative-free-numbered','alternative-free-unnumbered'];group=[next(s for s in cases if s['id']==i) for i in ids]
    seed={x:'PASS' for x in m.PRIOR_OK if x not in ids};seed['deposit-free-edit-and-compare']='FAIL'
    old.state_summary.return_value=(seed,1346196800,[{'status':'PASS'}]*20+[{'status':'FAIL'}]);old.sql.return_value='[12,12,12,5]'
    run=str(uuid.uuid4());self.enterContext(patch.object(rr,'PENDING',m.digest(run.encode())));j=dict(phase='start_requested',ids=ids,run=run,quote=13*m.PER_TURN)
    w=old.STATE/run;f=old.JOBS/run;w.mkdir();f.mkdir();ev=b'evidence';evh=m.digest(ev)
    old.atomic_json(old.STATE/'campaign.json',dict(transfer='a'*64,previousSettledAtoms=1064352400,evidence=evh,jobs=[j]));(old.STATE/'offline.json').write_bytes(ev);(old.STATE/'lock').write_bytes(b'x')
    dp=dict(runId=run,userId='empty_workspace',dataset='empty_workspace',requests=[]);desc=dict(sha=rr.OLD)
    rows=[];docs={};bills=[];planned=[];events=[]
    for n,(s,i,t) in enumerate(m.paired(group)):
        name=s['id']+'-t'+str(i).zfill(2);planned.append(name);rid=str(uuid.uuid4());dp['requests'].append(dict(id=rid,questionSha256=m.digest_request(t['text'])))
        if n==12:rows.append(dict(case=name,status='NOT_RUN'));continue
        model1=s['id']==ids[0] and i==2;model2=s['id']==ids[1] and i==1;failed=n==11;nc=2 if model1 or model2 else int(failed);status='FAIL' if failed else 'PASS';route='unclassified' if failed else 'weak_review' if nc else 'server'
        tokens=[(10913,336),(544,740)] if model1 else [(4749,1171),(828,296)] if model2 else [(9003,1483)] if failed else []
        spent=0;calls=[]
        for k,(ti,to) in enumerate(tokens):
            cost=ti*15860+to*61000;spent+=cost;bills.append(dict(request=rid,owner=dp['userId'],step='assistant_'+str(k),state='settled',model=m.MODEL,reported=m.MODEL,reserved=str(m.EACH),spent=str(cost),input=ti,output=to,version='cloud-261015-oss120'))
            calls.append(dict(phase='check_changes' if k else 'understand',state='received',value={'intent':{'steps':[]}}))
        result=dict(status='failed' if failed else t['status'],replayed=False,code='PROVIDER_REPLY_INVALID' if failed else None)
        rows.append(dict(case=name,scenario=s['id'],turn=i,requestId=rid,status=status,actualRoute=route,actualStatus=result['status'],expectedRoute=t['route'],checks={'billing':True},billingChecked=True,
          calls=nc,inputTokens=sum(x[0] for x in tokens),outputTokens=sum(x[1] for x in tokens),heldAtoms='0',spentAtoms=str(spent),ms=1,failedAssertions=[dict(check='sections',path='answer.report.sections',op='length')] if failed else [],
          replayed=False,code=result['code'],failureClass='OUTCOME_MISMATCH' if failed else None,originalRouteOk=not failed))
        docs[rid]=dict(answer={'text':'test'},result=result,calls=calls,text=t['text'],storedQuestion=t['text'],project='staging/acceptance/'+run,noAction=True,same=True,title='Автопроверка: '+s['fixture']+' / '+s['id'],chat=s['id'],epoch='one',count=len(s['turns']))
        events.extend([dict(event='request',case=name,requestId=rid),dict(event='result',case=name,requestId=rid,status=status)])
    assert sum(int(x['spent']) for x in bills)==658532820
    report=dict(runId=run,runnerSha=rr.OLD,deployedSha=rr.OLD,modelMode='weak_only',fixtureSha=m.PINS[group[0]['fixture']],offlineEvidenceSha=evh,planned=13,
      counts={'FAIL':1,'BLOCKED':0},status='INCOMPLETE_OR_FAILED',violations=['RUNNER_FAILED'],rows=[{k:v for k,v in x.items() if k in ('case','status','actualRoute')} for x in rows],
      measurements=dict(finalCalls=5,finalHeldAtoms='0',finalSpentAtoms='658532820'))
    old.node_json.return_value=report;old.safe_cost=m.safe_cost;old.bill_rows.return_value=bills;old.linked_records.return_value=docs
    old.prove_group.return_value=[d['id'] for d in dp['requests']]
    hdr=dict(version='cashneuro-acceptance-journal/1',runId=run,runnerSha=rr.OLD,deployedSha=rr.OLD,fixtureSha=report['fixtureSha'],evidenceSha=evh,planned=planned,scenarios=ids)
    old.read_worker_journal.return_value=b''.join((json.dumps(x)+'\n').encode() for x in [hdr,*events,dict(event='runner_exit',outcome='stopped')]);old.OPS=root
    for p,v in [(w/'draft.json',dp),(old.PERMITS/('authorization-'+run+'.json'),dp),(f/'job.json',desc),(w/('job-'+run+'.json'),desc),(f/'status.json',dict(runId=run,sha=rr.OLD,phase='reconciliation_required',submitted=12,requests=13))]:old.atomic_json(p,v)
    (f/'evidence.json').write_bytes(ev);(f/'http.log').write_text('\n'.join('ACCEPTANCE_CASE '+json.dumps(x) for x in rows)+'\nSTOP: ACCEPTANCE_FIRST_FAILURE\n')
    self.paused=old.PERMITS/('paused-'+run)
    def pause(cmd):
        if cmd!='paid pause '+run:raise AssertionError(cmd)
        self.paused.write_bytes(b'1\n');return {'phase':'paused'}
    ctl.root_request.side_effect=pause;self.ctl=ctl;self.archive=w/'verified-received-failure.json';self.dst=old.STATE/('retired-for-'+rr.CANDIDATE+'.json')
 def test_retirement_exact_12_no_retry_and_crash_reentry(self):
    self.r.close(self.m,self.new);self.r.close(self.m,self.new)
    a=json.loads(self.archive.read_text());self.assertEqual((a['calls'],a['spentAtoms']),(5,658532820));self.assertEqual(a['turns'][-1]['diagnosticClassification'],'RECEIVED_INVALID_PLAN_SETTLED')
    self.assertEqual(json.loads(self.dst.read_text())['spentAtoms'],2004729620);self.assertEqual(self.ctl.root_request.call_count,1)
 def test_13th_request_or_hold_blocks_deploy(self):
    self.m.sql.return_value='[13,12,12,5]'
    with self.assertRaisesRegex(ValueError,'OLD_EXTRA_ADMISSION_OR_COST'):self.r.close(self.m,self.new)
    self.assertFalse(self.paused.exists());self.assertFalse(self.dst.exists())
