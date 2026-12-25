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
        for ids in ['one,one','a,b,c,d','../private','a/manifest']:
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
                self.assertEqual(m.execute(),0);self.assertEqual(len(asked),2);self.assertEqual(outputs[-1]['status'],'PREVIOUS_BATCH_NO_RESEND')
if __name__=='__main__':unittest.main()
