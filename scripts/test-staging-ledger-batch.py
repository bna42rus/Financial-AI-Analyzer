import importlib.util
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('batch',Path(__file__).with_name('staging-ledger-batch.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
repo=Path(__file__).resolve().parents[1]
def oracle(data):return m.node(repo,data,shutil.which('node'))
class Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases=oracle({'op':'plan','ids':m.FIRST})
    def test_only_public_case_can_be_echoed_on_failure(self):
        q='Посчитай продукты по Т-Банку дороже 1000 рублей за октябрь 2026.'
        v=m.scrub_failure({'codes':['TASK_X','ignore me'],'intent':{'action':'read','metric':'expenses','conditions':[
            {'field':'amount','op':'set','expression':'>1000'},{'field':'merchant','op':'set','expression':'Т-Банк'},
            {'field':'merchant','op':'set','expression':'private-secret-account'},{'field':'amount','op':'set','expression':'>10001'}]}},q)
        self.assertEqual(m.scrub_failure({'relevance':'clarify','missingField':'period'},q)['missingField'],'period')
        self.assertIsNone(m.scrub_failure({'relevance':'unknown-sensitive','missingField':'untrusted-text'},q)['relevance'])
        self.assertEqual(v['codes'],['TASK_X']);self.assertEqual([x['expression'] for x in v['modelIntent']['conditions']],['>1000','Т-Банк','[not a verified public literal]','[not a verified public literal]'])
    def test_prompt_quality_probe_is_separate_and_requires_actual_billing_and_precise_gap(self):
        def forbidden(*args):self.fail('no gold replacement')
        with self.assertRaises(ValueError):m.cases_for(m.PROMPT_ID+',other',[m.PROMPT_ID,'other'],repo,forbidden)
        case=m.cases_for(m.PROMPT_ID,[m.PROMPT_ID],repo,forbidden)[0];self.assertEqual(case['fixture'],'supplemental-prompt-quality')
        response={'result':{'status':'ambiguous','replayed':False},'answer':{'mode':'clarification','notice':{'code':'TASK_CLARIFICATION_REQUIRED'},'text':'За какой период считать?','clarificationDraft':{'question':m.PROMPT_QUESTION}}}
        b={'receiptVerified':True,'providerExercised':True,'modelCalls':1};r={'calls':1,'timings':{'route':'primary'}};detail={'missingField':'period','relevance':'clarify'}
        self.assertTrue(m.judge_prompt(response,b,r,detail)['ok'])
        for bad in [{**b,'providerExercised':False},{**b,'receiptVerified':False}]:self.assertFalse(m.judge_prompt(response,bad,r,detail)['ok'])
        self.assertFalse(m.judge_prompt(response,b,r,{**detail,'missingField':'metric'})['ok'])
        response['answer']['query']={};self.assertFalse(m.judge_prompt(response,b,r,detail)['ok'])
    def test_exact_frozen_manifest_and_budget(self):
        self.assertEqual(len(oracle({'op':'list'})),360);self.assertEqual(m.choose(m.PRESET),m.FIRST)
        self.assertEqual(m.cap_atoms('6.68',2225201920,3),6680000000)
        for amt in ['6.67',None,'11','Infinity','2.3E9']:
            with self.assertRaises(ValueError):m.cap_atoms(amt,2225201920,3)
        for ids in ['one,one',','.join('x'+str(i) for i in range(21)),'../private','a/manifest']:
            with self.assertRaises(ValueError):m.choose(ids)
        with self.assertRaises(ValueError):oracle({'op':'plan','ids':['not-a-public-safe-case']})
    def gold(self,index,model=False,wrong=False):
        c=self.cases[index];turn=c['expected'];q={'metric':'expenses','grouping':'none','filter':{'from':'2026-10-01','through':'2026-10-31','bankId':'tbank'}}
        threshold={'food-bank-threshold-base':('amountFrom','100001'),'food-bank-upper-strict':('amountThrough','239999'),'food-bank-upper-inclusive':('amountThrough','240000')}
        k,v=threshold[c['id']];q['filter'][k]=v
        # The field name used by the retained gold is authoritative.
        field=next(x['path'].split('.')[-1] for x in turn['checks'] if x.get('value')==v)
        q['filter'][field]=v
        value='0' if index==1 else '240000'
        billing=[{'model':'openai/gpt-oss-120b','reportedModel':'openai/gpt-oss-120b','slot':'assistant_0','state':'settled'}] if model else []
        r={'calls':int(model),'billing':billing,'heldAtoms':'0','timings':{'route':'primary' if model else 'server','reviewDecision':'server_proof',
               'calls':[{'model':'openai/gpt-oss-120b','phase':'understand','reserved':True}] if model else []}}
        return oracle({'op':'judge','id':c['id'],'response':{'result':{'status':'completed','replayed':False},'answer':{'query':q,'analysis':{'value':value}}},
                       'receipt':r,'labels':[str(x) for x in range(1,21)],'selection':[2] if wrong else ([] if index==1 else [1]),'sections':{},'anchor':'2026-12-25'})
    def test_distinct_boundaries_original_oracles_and_observed_routes(self):
        for i in range(3):
            r=self.gold(i,model=i==0);self.assertTrue(r['ok'],r);self.assertEqual(r['observedRoute'],'weak_one' if i==0 else 'server')
        failure=self.gold(0,wrong=True);self.assertFalse(failure['ok']);self.assertTrue(any(x['check']=='exact-selection' for x in failure['failedAssertions']))
    def test_sequential_first_failure_and_unknown_never_assumed_free(self):
        attempted=[]
        def one(case):
            attempted.append(case['id'])
            if len(attempted)==2:raise ValueError('UNKNOWN')
            return {'case':case['id'],'status':'PASS','elapsedMs':100,'totals':{'receiptVerified':True,'providerExercised':True,'modelCalls':1,'inputTokens':500,'outputTokens':50,'settledRub':'0.01098','heldRub':'0'}}
        with patch.object(m,'printj'):
            rows=m.run_serial(self.cases,one)
        self.assertEqual(attempted,m.FIRST[:2]);summary=m.totals(rows)
        self.assertEqual(summary['knownSettledRub'],'0.01098');self.assertEqual(summary['modelCallsConfirmed'],1);self.assertIsNone(summary['finalConfiguredCostRub'])
        self.assertEqual(len(m.run_serial(self.cases,lambda _: {'status':'FAIL'})),1)
    def test_operator_orchestration_no_resend_and_no_third_dispatch_after_failure(self):
        import contextlib,datetime as dt,json,sys,tempfile,types
        import importlib.util
        src=repo/'scripts/staging-ledger-diagnostic.py';sp=importlib.util.spec_from_file_location('deployed',src);deployed=importlib.util.module_from_spec(sp);sp.loader.exec_module(deployed)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);work=root/'journal';permits=root/'permits';cfg=root/'config.json'
            cfg.write_text(json.dumps({'sourceSha256':'f'*64,'realm':'staging/finance','monthly':{'version':'cashneuro-staging-monthly/3','limitRub':None},
                 'cost':{'price':{'currency':'RUB','inputRubPerMillion':'15.86','outputRubPerMillion':'61'}}}))
            root_check=types.SimpleNamespace(returncode=0,stdout=b'')
            ops=types.SimpleNamespace(dataset_account=lambda k:{'email':'user@test.invalid','password':'private'})
            cost=types.SimpleNamespace(account=None,query=lambda *a,**kw:'ORIGINAL')
            b={'receiptVerified':True,'providerExercised':False,'modelCalls':0,'inputTokens':0,'outputTokens':0,'settledRub':'0','heldRub':'0','finalConfiguredCostRub':'0','billing':[]}
            r={'calls':0,'billing':[],'heldAtoms':'0','timings':{'route':'server','calls':[]}}
            asked=[];outputs=[];test=self
            class Session:
                cookies={'session':'synthetic'}
                def request(self,path,body=None,grant=None):
                    state={'syntheticStrongEligible':True,'syntheticAcceptance':{'dataSet':'standard_ledger','workspaceTotal':20,'labels':[str(x) for x in range(1,21)],
                          'generation':'g','revision':'1','sealSha256':'1'*64}}
                    if path=='/finance/analyzer-diagnostic':
                        test.assertEqual(len(list(permits.iterdir())),1)
                        cap=json.loads((permits/(grant+'.json')).read_bytes());test.assertEqual(cap['capAtoms'],'2225201920')
                        expected=test.cases[len(asked)]['expected'];test.assertEqual(expected['text'],body['text']);asked.append(body['text'])
                        ans={}
                        for c in expected['checks']:
                            if c['op']!='eq':continue
                            node=ans
                            for field in c['path'].split('.')[1:-1]:node=node.setdefault(field,{})
                            node[c['path'].split('.')[-1]]=c['value']
                        # Make the second strict-boundary case wrong but still correctly billed.
                        if len(asked)==2:ans['analysis']['value']='240000'
                        return {'answer':ans,'result':{'status':'completed','replayed':False}}
                    if path=='/finance/operations-selection':return {'operationIds':['1'] if len(asked)==1 else []}
                    tables={'/health':{'profile':'finance','analyzerNext':'all-staging','models':{'weak':'ready'}},'/auth/sign-in/email':{'status':'authenticated'},
                            '/session':{'scope':'active','capabilities':['finance'],'email':'user@test.invalid'},'/finance/analyzer-state':state,
                            '/finance/summary':{'generation':'g','revision':'1'},'/finance/analyzer-context':{'revision':'1','filter':{}},
                            '/finance/analyzer-chat':{'chatEpoch':'epoch'},'/auth/sign-out':{}}
                    return tables[path]
            core=types.SimpleNamespace(active=lambda _:None,safe=lambda *a,**kw:None,WORK=work,PERMITS=permits,ENV={},ISO=deployed.ISO,
                load=lambda p:ops if 'preflight' in p.name else cost,sql=lambda a,q:json.dumps({'accountFound':True,'heldAtoms':'0'}) if q=='ORIGINAL' else 'owner',
                rate_quote=deployed.rate_quote,Session=Session,write=deployed.write,billing=lambda *args:b)
            saved_node=m.node
            def wrapped_node(ignore,data):return saved_node(repo,data,shutil.which('node'))
            orig_path=m.Path;defpath=lambda p:cfg if p=='/etc/cashneuro/ai/assistant-staging.json' else orig_path(p)
            realrun=m.subprocess.run
            def run(args,*a,**kw):return root_check if args[0]=='/usr/bin/python3' else realrun(args,*a,**kw)
            with contextlib.ExitStack() as stack:
                for obj,key,value in [(m,'core',lambda:core),(m,'ROOT',root),(m,'Path',defpath),(m,'node',wrapped_node),(m,'load_billing',lambda *args:(b,r)),
                                      (m,'printj',outputs.append),(sys,'argv',['runner','--run',m.PRESET,'--max-rub','6.68','--confirm-run',m.PRESET]),
                                      (sys.stdin,'isatty',lambda:True),(m.subprocess,'run',run)]:
                    stack.enter_context(patch.object(obj,key,value))
                self.assertEqual(m.execute(),1);self.assertEqual(len(asked),2)
                self.assertEqual(outputs[-1]['notRun'],[m.FIRST[2]]);self.assertEqual(outputs[-1]['totals']['finalConfiguredCostRub'],'0')
                self.assertEqual(m.execute(),1);self.assertEqual(len(asked),2);self.assertEqual(outputs[-1]['status'],'PREVIOUS_BATCH_NO_RESEND')
    def test_collection_exact_remaining_and_shared_rolling_reserve(self):
        manifest=m.choose(m.REMAINING,oracle({'op':'list'}));self.assertEqual(len(manifest),347);self.assertEqual(len(set(manifest)),347);self.assertFalse(m.TESTED&set(manifest))
        self.assertEqual(len(oracle({'op':'plan','ids':manifest})),347)
        self.assertEqual(m.cap_atoms('10',2225201920,347,True),10000000000)
        with self.assertRaises(ValueError):m.cap_atoms('2.20',2225201920,347,True)
        with self.assertRaises(ValueError):m.cap_atoms('10.01',2225201920,347,True)
        cases=[{'id':i} for i in 'abcdef'];asked=[];quote=2225201920
        def row(id,amt='1.50',status='PASS'):
            spent=str(amt);return {'case':id,'status':status,'datasetUnchanged':True,'noProposal':True,'freshReply':True,
               'observedRoute':'weak_one','diagnosticRouteMatches':True,'checks':[{'check':'fresh','ok':True},{'check':'no-write','expected':'absent','actual':'absent','ok':True}],
               'totals':{'receiptVerified':True,'providerExercised':True,'modelCalls':1,'inputTokens':500,'outputTokens':50,'settledRub':spent,'heldRub':'0','finalConfiguredCostRub':spent}}
        def one(c):asked.append(c['id']);return row(c['id'],status='FAIL' if c['id']=='b' else 'PASS')
        rs,code=m.run_collection(cases,one,[],6_680_000_000,quote,True);self.assertEqual(asked,list('abc'))
        self.assertEqual(code,'NEXT_FULL_RESERVE_EXCEEDS_CAP');self.assertEqual(m.batch_summary(list('abcdef'),rs,code)['failed'],1)
        asked.clear();same,reason=m.run_collection(cases,one,rs,6_680_000_000,quote,True)
        self.assertEqual(asked,[]);self.assertEqual(same,rs);self.assertEqual(reason,code)
        # A settled functional mismatch is not terminal in collect mode. Unknown charge or unsafe scopes are.
        for change in [{'datasetUnchanged':False},{'freshReply':False},{'observedRoute':'unclassified'},{'noProposal':False},{'totals':{**row('x')['totals'],'heldRub':'1','finalConfiguredCostRub':None}}]:
            rs,reason=m.run_collection(cases,lambda c:{**row(c['id'],status='FAIL'),**change},[],10**10,quote,True)
            self.assertEqual(len(rs),1);self.assertIsNotNone(reason)
        rs,reason=m.run_collection(cases,lambda c:row(c['id'],status='FAIL'),[],10**10,quote,False);self.assertEqual(len(rs),1);self.assertEqual(reason,'FIRST_FAILURE')
        rs,reason=m.run_collection(cases,lambda c:(_ for _ in ()).throw(RuntimeError('IO_AFTER_SEND')),[],10**10,quote,True)
        self.assertEqual(rs[0]['status'],'STOP_NO_RETRY');self.assertIsNone(m.totals(rs)['finalConfiguredCostRub'])
        self.assertNotIn('a',m.batch_summary(list('abcdef'),rs,reason)['notRun'])
    def test_collection_all_347_product_failures_reported_zero_calls(self):
        manifest=m.choose(m.REMAINING,oracle({'op':'list'}));cases=[{'id':i} for i in manifest]
        def one(c):
            fail=c['id'] in (manifest[2],manifest[198]);return {'case':c['id'],'status':'FAIL' if fail else 'PASS','datasetUnchanged':True,'noProposal':True,'freshReply':True,
               'observedRoute':'server','diagnosticRouteMatches':True,'checks':[{'check':'fresh','ok':True},{'check':'no-write','expected':'absent','actual':'absent','ok':True},{'check':'sum','ok':not fail}],
               'totals':{'receiptVerified':True,'providerExercised':False,'modelCalls':0,'inputTokens':0,'outputTokens':0,'settledRub':'0','heldRub':'0','finalConfiguredCostRub':'0'}}
        rows,why=m.run_collection(cases,one,[],10000000000,2225201920,True);final=m.batch_summary(manifest,rows,why)
        self.assertEqual((len(rows),why,final['batchStatus'],final['passed'],final['failed'],final['checksFailed'],final['notRun']),
                         (347,None,'COMPLETE_WITH_FAILURES',345,2,2,[]))
        repeated,why=m.run_collection(cases,lambda _:self.fail('replayed'),rows,10000000000,2225201920,True);self.assertEqual(rows,repeated)

    def test_separate_paid_execution_proof_and_frozen_failure(self):
        import copy,json,tempfile,types,hashlib
        from unittest.mock import patch
        ids=m.choose(m.REMAINING,oracle({'op':'list'}));case=ids[0];quote=2225201920;cap=10**10
        b={'modelCalls':1,'providerExercised':True,'receiptVerified':True,'inputTokens':13535,'outputTokens':925,
           'settledRub':'0.2710901','heldRub':'0','finalConfiguredCostRub':'0.2710901'}
        r={'case':case,'status':'FAIL','question':'synthetic','noProposal':True,'freshReply':True,'datasetUnchanged':True,'observedRoute':'unclassified','diagnosticRouteMatches':False,
          'checks':[{'check':'fresh','ok':True},{'check':'no-write','expected':'absent','actual':'absent','ok':True}],'totals':b,'requestId':'r','runId':'z'}
        j={'sha':m.PREDECESSOR,'case':case,'request':'r','run':'z','chat':'c','chatEpoch':'e','result':r,'quote':str(quote)}
        mdl='openai/gpt-oss-120b'
        doc={'chat':{'id':'c','epoch':'e'},'taskCount':1,'messageCount':1,'task':{'id':'r','project':'staging/diagnostic/z','state':'completed','grant':'1'*64,
          'body':{'chatId':'c','chatEpoch':'e','text':'synthetic'}},'message':{'id':'r','question':'synthetic','answer':{}},'receiptHash':'2'*64,
          'receipt':{'result':{'timings':{'route':'primary','reviewDecision':'not_reached','calls':[{'model':mdl,'phase':'understand','reserved':True}]}},
           'calls':[{'state':'received','phase':'understand','value':{}}]},'commercial':{'cost':[{'project':'staging/diagnostic/z','step':'assistant_0',
            'model':mdl,'quoted':mdl,'state':'settled','reserved':str(quote),'spent':'271090100','input':13535,'output':925}],
            'dispatch':[{'state':'completed','step':'assistant_0','usage':'reported'}]}}
        self.assertFalse(m.collection_safe(r,quote));proof=m.failed_execution_route(doc,j,r,quote);self.assertEqual(proof,'weak_one')
        row={**r,'verifiedExecutionRoute':proof};self.assertTrue(m.collection_safe(row,quote));self.assertEqual(row['status'],'FAIL')
        for path,val in [(('task','project'),'wrong'),(('message','answer'),{'proposal':{}}),(('receipt','calls',0,'state'),'unknown'),
           (('receipt','calls',0,'transport'),{'code':'UNKNOWN'}),(('receipt','result','timings','routeReason'),'recovery'),
           (('receipt','result','timings','calls',0,'reserved'),False),(('commercial','cost',0,'model'),'other'),(('commercial','dispatch',0,'state'),'received')]:
            d=copy.deepcopy(doc);part=d
            for k in path[:-1]:part=part[k]
            part[path[-1]]=val
            self.assertIsNone(m.failed_execution_route(d,j,r,quote),path)
        # The staging API recorded the reviewer it refused before reserving or sending.
        # Keep the original FAIL while certifying one paid transport, never two or unknown.
        failed={'status':'failed','code':'SEMANTIC_REVIEW_FAILED','replayed':False}
        d=copy.deepcopy(doc);d['task']['reply']={'result':failed};rr=d['receipt']['result'];rr['result']=failed
        rr['timings'].update(reviewDecision='model_review',failureCode='SEMANTIC_REVIEW_FAILED')
        rr['timings']['calls'].append({'phase':'check_changes','reserved':False,'model':mdl,'contract':'cashneuro-next-review/1'})
        self.assertEqual(m.failed_execution_route(d,j,r,quote),'weak_one')
        for change in ['reserved','dispatch','receipt','unknownModel','reason','unknownCost','absentCode']:
            omit=copy.deepcopy(d);tim=omit['receipt']['result']['timings']
            if change=='reserved':tim['calls'][1]['reserved']=True
            if change=='dispatch':omit['commercial']['dispatch'].append({'state':'completed','step':'assistant_1','usage':'reported'})
            if change=='receipt':omit['receipt']['calls'].append({'phase':'check_changes','state':'received'})
            if change=='unknownModel':tim['calls'][1]['model']='different'
            if change=='reason':tim['routeReason']='recovery'
            if change=='unknownCost':omit['commercial']['cost'].append({'state':'unknown'})
            if change=='absentCode':tim.pop('failureCode')
            self.assertIsNone(m.failed_execution_route(omit,j,r,quote),change)
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);fake=types.SimpleNamespace(WORK=work,safe=lambda *a,**kw:None,billing=lambda *args:b)
            pk=hashlib.sha256(json.dumps([m.PREDECESSOR,m.CATALOG,ids],separators=(',',':')).encode()).hexdigest()
            meta={'sha':m.PREDECESSOR,'catalog':m.CATALOG,'quote':str(quote),'cap':str(cap),'ids':ids,'retireCreated':True,'collectAll':True}
            (work/('batch-'+pk+'.json')).write_text(json.dumps(meta))
            jp=work/(m.PREDECESSOR+'-'+case+'.json');jp.write_text(json.dumps({**j,'plan':pk}));initial=jp.read_bytes()
            with patch.object(m,'LIVE','a'*40),patch.object(m,'snapshot',return_value=json.dumps(doc)):
                val=m.carry_single_failure(fake,None,{},'owner',ids,quote,m.PREDECESSOR,cap);self.assertEqual(val['remainingAtoms'],'9728909900');self.assertEqual(jp.read_bytes(),initial)
                with self.assertRaisesRegex(ValueError,'CARRY_PLAN_CHANGED'):m.carry_single_failure(fake,None,{},'owner',ids,quote,m.PREDECESSOR,cap-1)
                (work/(m.PREDECESSOR+'-second.json')).write_text('{}')
                with self.assertRaisesRegex(ValueError,'EXACTLY_ONE_PRIOR_CASE'):m.carry_single_failure(fake,None,{},'owner',ids,quote,m.PREDECESSOR,cap)
    def test_archive_survives_lost_retirement_ack_and_detects_corruption_or_changed_bill(self):
        import json,tempfile,types,hashlib
        from unittest.mock import patch
        p=repo/'scripts/staging-ledger-diagnostic.py';sp=importlib.util.spec_from_file_location('deployed',p);core=importlib.util.module_from_spec(sp);sp.loader.exec_module(core)
        with tempfile.TemporaryDirectory() as d:
            work=Path(d);permits=work/'permit';permits.mkdir()
            fake=types.SimpleNamespace(WORK=work,PERMITS=permits,safe=lambda *a,**kw:None,write=core.write,ISO=core.ISO)
            quote=2225201920; bill={'receiptVerified':True,'providerExercised':True,'modelCalls':1,'inputTokens':3608,'outputTokens':440,'settledRub':'0.08406288','heldRub':'0','finalConfiguredCostRub':'0.08406288'}
            j={'case':'example','sha':m.LIVE,'plan':'e'*64,'request':str(m.uuid.uuid4()),'chat':str(m.uuid.uuid4()),'chatEpoch':str(m.uuid.uuid4()),'run':str(m.uuid.uuid4()),'user':'synthetic','quote':str(quote),'result':{'status':'PASS','question':'synthetic','totals':bill}}
            jp=lambda id:work/(id+'.json')
            live={'chat':{'epoch':j['chatEpoch']},'receipt':{'calls':[{}]},'receiptHash':'f'*64,'task':{'id':j['request']},'message':{'question':'synthetic'},'taskCount':1,'messageCount':1,'commercial':{'cost':[{'spent':'84062880'}]}}
            sent=[]
            class FakeSession:
                def request(self,path,body,lifecycle):
                    sent.append(body);permit=json.loads((permits/(j['run']+'.json')).read_bytes())
                    assert permit['phase']=='retire' and hashlib.sha256(m.archive_path(fake,j).read_bytes()).hexdigest()==permit['archive']
                    live.update(chat=None,task=None,receipt=None,taskCount=0,messageCount=0)
                    raise RuntimeError('LOST_RESPONSE')
            seal={'sealSha256':'1'*64,'generation':'g','revision':'1'};settings={'sourceSha256':'2'*64}
            with patch.object(m,'snapshot',lambda *a:json.dumps(live,separators=(',',':'))):
                a=m.save_evidence(fake,None,j,jp);self.assertEqual(a,m.save_evidence(fake,None,j,jp))
                with self.assertRaisesRegex(RuntimeError,'LOST_RESPONSE'):m.retire_archived(fake,None,FakeSession(),a,jp,seal,settings)
                self.assertEqual(len(sent),1);self.assertFalse(any(permits.iterdir()))
                m.retire_archived(fake,None,FakeSession(),a,jp,seal,settings);self.assertEqual(len(sent),1)
                recovered=json.loads(jp(j['case']).read_bytes());self.assertTrue(recovered['retired']);self.assertEqual(m.archived_billing(fake,None,recovered),(bill,True))
                live['commercial']['cost'][0]['spent']='0'
                with self.assertRaisesRegex(ValueError,'COMMERCIAL_EVIDENCE_CHANGED'):m.archived_billing(fake,None,recovered)
                m.archive_path(fake,j).write_text('tampered')
                with self.assertRaisesRegex(ValueError,'ARCHIVE_DIGEST_CHANGED'):m.archived(fake,recovered)
    def test_exact_175_campaign_only_two_retests_and_172_unseen_old_data_immutable(self):
        import json,tempfile,types,hashlib,copy
        from decimal import Decimal
        from unittest.mock import patch
        ids=m.choose(m.REMAINING,oracle({'op':'list'}));cases=oracle({'op':'plan','ids':ids});prior=m.COLLECTION_SOURCE;pk=m.campaign_plan(prior,ids)
        old={'sha':m.PREDECESSOR,'case':ids[0],'requestId':str(m.uuid.uuid4()),'runId':str(m.uuid.uuid4()),'settledAtoms':'271090100','remainingAtoms':'9728909900'}
        cap=10**10;quote=2225201920
        with tempfile.TemporaryDirectory() as dir:
            work=Path(dir);docs={};last=cases[174]['id'];self.assertEqual(last,'savings-explicit-net-baseline')
            owner='synthetic';m1=types.SimpleNamespace(WORK=work,safe=lambda *a,**kw:None,sql=lambda *a:owner,billing=lambda c,s,e,j:j['result']['totals'])
            (work/('batch-'+pk+'.json')).write_text(json.dumps({'sha':prior,'ids':ids,'cap':str(cap),'carry':old,'quote':str(quote),'catalog':m.CATALOG,'collectAll':True,'retireCreated':True}))
            def jp(id):return work/(prior+'-'+id+'.json')
            for c in cases[:175]:
                id=c['id'];p= id==last;cost='0.27171474' if p else '0';j={k:str(m.uuid.uuid4()) for k in ('request','run','chat','chatEpoch')}
                j.update(case=id,sha=prior,plan=pk,quote=str(quote),user=owner)
                b={'receiptVerified':True,'providerExercised':p,'modelCalls':int(p),'settledRub':cost,'heldRub':'0','finalConfiguredCostRub':cost}
                r={'status':'FAIL' if id in m.COLLECTION_RETEST else 'PASS','ok':id not in m.COLLECTION_RETEST,'case':id,'requestId':j['request'],'runId':j['run'],'fixture':c['fixture'],'fixtureSha256':c['sha'],
                    'question':c['expected']['text'],'checks':[{'ok':True}],'datasetUnchanged':True,'freshReply':True,'noProposal':True,'observedRoute':'unclassified' if p else 'server','totals':b}
                ch={'id':j['chat'],'epoch':j['chatEpoch']};body={'chatId':j['chat'],'chatEpoch':j['chatEpoch'],'text':r['question']}
                docs[id]={'chat':ch,'task':{'id':j['request'],'project':'staging/diagnostic/'+j['run'],'body':body,'state':'completed'},'taskCount':1,'messageCount':1,'receiptHash':'d'*64,'message':{'id':j['request'],'question':r['question'],'answer':{}}}
                j['result']=r
                if not p:j.update(archive='d'*64,retired=True)
                jp(id).write_text(json.dumps(j))
            def hist():return m.verified_history(m1,types.SimpleNamespace(account=None),{},'test@invalid',cases,quote,prior,cap)
            with patch.object(m,'carry_single_failure',return_value=old),patch.object(m,'archived_billing',side_effect=lambda u,c,j:(j['result']['totals'],True)),patch.object(m,'archived',side_effect=lambda u,j:docs[j['case']]),patch.object(m,'snapshot',side_effect=lambda u,c,j:json.dumps(docs[j['case']])),patch.object(m,'failed_execution_route',return_value='server') as guard:
                before={p.name:p.read_bytes() for p in work.iterdir()};h=hist();self.assertEqual(h['settledAtoms'],'542804840');self.assertEqual(h['remainingAtoms'],'9457195160')
                self.assertEqual(len(h['historicalPassed']),173);self.assertEqual(len(set(ids)-set(h['historicalPassed'])),174);self.assertEqual(set(h['retest']),m.COLLECTION_RETEST)
                self.assertEqual(before,{p.name:p.read_bytes() for p in work.iterdir()});self.assertTrue(guard.called)
                extra=jp(ids[175]);extra.write_text('{}')
                with self.assertRaisesRegex(ValueError,'CASE_SET_CHANGED'):hist()
                extra.unlink()
                with patch.object(m,'failed_execution_route',return_value=None):
                    with self.assertRaisesRegex(ValueError,'FAILED_ROUTE_UNPROVED'):hist()
                bad=json.loads(jp(last).read_bytes());bad['result']['totals']['finalConfiguredCostRub']=None;jp(last).write_text(json.dumps(bad))
                with self.assertRaisesRegex(ValueError,'BILLING_CHANGED'):hist()
                jp(last).write_bytes(before[jp(last).name])
                docs[last]['chat']['epoch']='wrong'
                with self.assertRaisesRegex(ValueError,'SCOPE_CHANGED'):hist()
                summary={'totals':{'finalConfiguredCostRub':'0.01'}};m.historical_summary(summary,h,cap);self.assertEqual(Decimal(summary['combinedConfirmedRub']),Decimal('0.55280484'))
if __name__=='__main__':unittest.main()
