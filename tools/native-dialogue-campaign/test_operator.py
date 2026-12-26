import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import uuid
from unittest.mock import patch
P=Path(__file__).with_name('operator.py')
sp=importlib.util.spec_from_file_location('cn_dialogue',P);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m)

class Tests(unittest.TestCase):
 def setUp(self):
    self.catalog=m.load_catalog(P.resolve().parents[2])
 def test_gate_starts_exact_missing_once_and_never_reruns_or_pays(self):
    from unittest.mock import Mock,call
    def st(p,**fields):return dict(sha=m.SHA,phase=p,paidCalls=0,**fields)
    tool=Mock();tool.root_request.side_effect=[st('missing'),st('queued'),st('missing'),st('running',completedBatches=1,batches=7),st('passed',checks=2220)]
    with patch.object(m.time,'sleep'),patch.object(m,'calendar_wait',return_value=0),patch.object(m,'show'):self.assertEqual(m.free_gate(tool)['phase'],'passed')
    self.assertEqual(tool.root_request.call_args_list.count(call('offline start '+m.SHA)),1)
    for p in ['passed','blocked','interrupted']:
        tool=Mock();tool.root_request.return_value=st(p)
        with patch.object(m,'show'):self.assertEqual(m.free_gate(tool)['phase'],p)
        tool.root_request.assert_called_once_with('offline status '+m.SHA)
    for change in ({'sha':'f'*40},{'paidCalls':1}):
        tool=Mock();tool.root_request.return_value={**st('passed'),**change}
        with self.assertRaisesRegex(ValueError,'IDENTITY'):m.free_gate(tool)
 def test_pins_and_disjoint_model_candidates(self):
    s=m.summary(self.catalog,100*10**9);self.assertEqual((s['scenarios'],s['turns'],s['dialogues'],s['modelExpectedTurns']),(40,159,36,41))
    self.assertFalse(any(c['dataset']=='standard_ledger' and len(c['turns'])==1 for c in self.catalog))
    self.assertEqual(s['allTurnsAbsoluteUpperRub'],'1061.42131584');self.assertEqual(s['jobsIfZeroCost'],15)
    for c in self.catalog:
        self.assertTrue(all(any(k['path']=='answer.proposal' and k['op']=='absent' for k in t['checks']) for t in c['turns']))
 def test_complete_ordered_scenarios_cap_before_approval(self):
    cap=m.capvalue('100');gs=m.planned(self.catalog,cap);self.assertEqual(len([s for g in gs for s in g]),len({s['id'] for g in gs for s in g}))
    for g in gs:
        self.assertEqual(len({s['fixture'] for s in g}),1);self.assertLessEqual(len(m.paired(g))*m.PER_TURN,cap);self.assertLessEqual(len(m.paired(g)),25)
    with self.assertRaisesRegex(ValueError,'EXCEEDS_BALANCE'):m.next_job(self.catalog,set(),m.PER_TURN-1)
    for v in ('-1','1e3','1.0000000001','1000.000000001','nan',''):
        with self.assertRaises(ValueError):m.capvalue(v)
 def test_ledger_guards(self):
    rq=str(uuid.uuid4());b={'request':rq,'owner':'synth','step':'assistant_0','state':'settled','model':m.MODEL,'reported':m.MODEL,
       'version':'cloud-261015-oss120','reserved':str(m.EACH),'spent':'10980000','input':500,'output':50}
    self.assertEqual(m.safe_cost([b],'synth',{rq}),10980000)
    for change in ({'owner':'other'},{'request':str(uuid.uuid4())},{'state':'unknown'},{'spent':'0'},{'reported':'other'},{'input':600},{'step':'assistant_3'},{'reserved':'1'}):
        with self.assertRaises(ValueError):m.safe_cost([{**b,**change}],'synth',{rq})
    with self.assertRaises(ValueError):m.safe_cost([b,b],'synth',{rq})
 def case_input(self,fail=False):
    base=self.catalog[0]
    x={**base,'id':'scenario-one','turns':base['turns'][:2]}
    y={**base,'id':'scenario-two','turns':base['turns'][:1]}
    cs=[x,y];run=str(uuid.uuid4());sha='f'*64;rows=[];docs={};rr=[];perm=[]
    for z,(s,i,t) in enumerate(m.paired(cs)):
        name=s['id']+'-t'+str(i).zfill(2);rid=str(uuid.uuid4());perm.append({'id':rid,'questionSha256':m.digest_request(t['text'])})
        stat='PASS' if not fail else 'FAIL' if z==0 else 'NOT_RUN'
        rr.append({'case':name,'status':stat,'actualRoute':'server'})
        if stat=='NOT_RUN':rows.append({'case':name,'status':stat});continue
        row={'case':name,'scenario':s['id'],'turn':i,'expectedRoute':t['route'],'runId':run,'status':stat,'requestId':rid,'checks':{'billing':True},'billingChecked':True,'replayed':False,
          'actualRoute':'server','calls':0,'inputTokens':0,'outputTokens':0,'ms':110,'spentAtoms':'0','heldAtoms':'0','actualStatus':t['status'],'originalRouteOk':True}
        rows.append(row);docs[rid]={'id':rid,'chat':s['id'],'epoch':'test','count':1 if fail or s==y else 2,'text':t['text'],'storedQuestion':t['text'],
           'title':'Автопроверка: '+s['fixture']+' / '+s['id'],'project':'staging/acceptance/'+run,'noAction':True,'same':True,'answer':{'text':'Ответ'},
           'result':{'status':t['status'],'replayed':False},'calls':[]}
    report={'runId':run,'runnerSha':m.SHA,'deployedSha':m.SHA,'modelMode':'weak_only','fixtureSha':m.PINS[base['fixture']],'offlineEvidenceSha':sha,
      'planned':3,'counts':{'FAIL':int(fail),'BLOCKED':0},'status':'INCOMPLETE_OR_FAILED' if fail else 'PASS','violations':['RUNNER_FAILED'] if fail else [],
      'rows':rr,'measurements':{'finalCalls':0,'finalHeldAtoms':'0','finalSpentAtoms':'0'}}
    return [cs,{'run':run,'quote':3*m.PER_TURN},{'userId':'synth','requests':perm},sha,'STOP: ACCEPTANCE_FIRST_FAILURE' if fail else '',report,docs,rows,[]]
 def test_full_same_chat_confirmation(self):
    args=self.case_input();res=m.analyze_job(*args);self.assertEqual(res['closed'],{'scenario-one':'PASS','scenario-two':'PASS'});self.assertEqual(len(res['turns']),3)
    broken=copy.deepcopy(args);list(broken[6].values())[1]['chat']='different'
    with self.assertRaisesRegex(ValueError,'CONVERSATION_CHANGED'):m.analyze_job(*broken)
 def test_fail_collects_but_no_followup_or_retry(self):
    args=self.case_input(True);res=m.analyze_job(*args);self.assertEqual(res['closed'],{'scenario-one':'FAIL'})
    self.assertEqual([x['status'] for x in res['turns']],['FAIL','BLOCKED_DEPENDENCY'])
    self.assertEqual([s['id'] for s in m.next_job(args[0],set(res['closed']),100*10**9)],['scenario-two'])
    for stop in ('STOP: ROUTING_UNSAFE_LEDGER_OR_LOCAL_DISPATCH','STOP: ACCEPTANCE_PAUSED',''):
        with self.assertRaises(ValueError):m.analyze_job(*[*args[:4],stop,*args[5:]])
 def test_refuse_mutation_bad_replay_and_unknown_cost(self):
    for change in ({'noAction':False},{'project':'other'},{'same':False},{'count':7},{'answer':{'proposal':{}}},{'result':{'replayed':True}}):
        args=self.case_input();next(iter(args[6].values())).update(change)
        with self.assertRaises(ValueError):m.analyze_job(*args)
    args=self.case_input();args[5]['measurements']['finalHeldAtoms']='1'
    with self.assertRaises(ValueError):m.analyze_job(*args)
 def test_projection_limits(self):
    value={'value':{'intent':{'action':'read','parameters':{'options':{'purpose':'savings','reductionPercent':15},'token':'secret','reasoning':'hidden','userId':'secret'}}}}
    out=m.model_fields(value);self.assertEqual(out['parameters'],{'options':{'purpose':'savings','reductionPercent':15}})
    self.assertNotIn('@',m.pretty('a@example.test'));self.assertNotIn('secret',json.dumps(out))
 def test_summary_separates_paid_vs_server_failures(self):
    inp=self.case_input(True);r=m.analyze_job(*inp);s=m.status({'cap':10**11,'jobs':[{'run':inp[1]['run'],'phase':'finished','result':r}]},inp[0])
    self.assertEqual((s['attemptedTurns'],s['dependentTurnsNotSent'],s['scenariosFailed'],s['notRunScenarios'],s['modelCoverage']),(1,1,1,['scenario-two'],'NO_PROVIDER_EXERCISED'))

 def test_one_known_model_call_and_full_semantics_vs_server_followups(self):
    args=self.case_input();rid=args[2]['requests'][0]['id'];row=args[7][0];row.update(actualRoute='weak_review',calls=2,inputTokens=1000,outputTokens=100,spentAtoms='21960000')
    params={'metric':'expenses','options':{'purpose':'savings','reductionPercent':15}}
    args[6][rid]['calls']=[{'phase':'understand','state':'received','value':{'intent':{'action':'read','parameters':params}}},{'phase':'check_changes','state':'received','value':{}}]
    args[5]['rows'][0]['actualRoute']='weak_review';args[5]['measurements'].update(finalCalls=2,finalSpentAtoms='21960000')
    for slot in (0,1):
        args[8].append({'owner':'synth','request':rid,'step':'assistant_'+str(slot),'state':'settled','model':m.MODEL,'reported':m.MODEL,'version':'cloud-261015-oss120','input':500,'output':50,'reserved':str(m.EACH),'spent':'10980000'})
    r=m.analyze_job(*args);self.assertEqual(r['turns'][0]['nativeModelOutput'][0]['parameters']['options'],params['options'])
    tot=m.status({'cap':10**11,'jobs':[{'run':args[1]['run'],'phase':'finished','result':r}]},args[0])
    self.assertEqual((tot['modelTurns'],tot['serverOnlyTurns'],tot['modelCalls'],tot['settledRubReconciled']),(1,2,2,'0.02196'))
 def test_native_gate_refuses_stale_or_partial_receipt_and_offline_plan_does_not_authorize(self):
    import subprocess
    root=P.resolve().parents[2]
    out=subprocess.check_output(['python3','-IB',str(P),'--plan']);self.assertEqual(json.loads(out)['paidCalls'],0)
    v=subprocess.run(['node','--disable-warning=ExperimentalWarning','--experimental-transform-types','--input-type=module','-e',m.JS],
        input=json.dumps({'evidence':{'commit':m.SHA,'planned':159},'sha':m.SHA}).encode(),cwd=root,capture_output=True,timeout=30)
    self.assertNotEqual(v.returncode,0);self.assertIn(b'ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED',v.stderr)
 def test_unknown_external_job_cannot_repeat_frozen_dialogue(self):
    with tempfile.TemporaryDirectory() as td:
        jobs=Path(td);d=jobs/'sample';d.mkdir()
        (d/'job.json').write_text(json.dumps({'sha':m.SHA,'fixture':self.catalog[0]['fixture'],'scenarios':[self.catalog[0]['id']]}))
        read=lambda p,n:p.read_bytes()
        with patch.object(m,'JOBS',jobs),patch.object(m,'safe_file',read):
            with self.assertRaisesRegex(ValueError,'PREEXISTING'):m.external_overlap(self.catalog,set())
            m.external_overlap(self.catalog,{'sample'})
if __name__=='__main__':unittest.main()
