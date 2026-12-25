import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch
import types,json
s=importlib.util.spec_from_file_location('diagnostic',Path(__file__).with_name('staging-ledger-diagnostic.py'))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)

class DiagnosticTests(unittest.TestCase):
    def test_explicit_run_is_exactly_one_case_with_owner_ceiling(self):
        quote=2225201920
        self.assertEqual(m.command_cap('2.23',m.SCENARIO,quote),2230000000)
        self.assertEqual(m.command_cap('2,22520192',m.SCENARIO,quote),quote)
        for amt,case in [(None,m.SCENARIO),('2.23',None),('2.23','all'),('2.22',m.SCENARIO),('11',m.SCENARIO),('NaN',m.SCENARIO),('2e1',m.SCENARIO)]:
            with self.assertRaises(ValueError):m.command_cap(amt,case,quote)
    def test_installed_or_root_owned_compatible_path_only(self):
        release=m.ROOT/'fd562c45c8b79b442a037a597459ac73507e982a'
        with patch.object(m,'safe'):
            m.verify_operator_location(release/'scripts/staging-ledger-diagnostic.py',release)
            for name in ['/tmp/runner.py','/run/unrelated/runner.py','/run/cashneuro-smoke.aabbccdd/other.py']:
                with self.assertRaises(ValueError):m.verify_operator_location(Path(name),release)
            with self.assertRaises(ValueError):m.verify_operator_location(Path('/run/cashneuro-smoke.aabbccdd/runner.py'),m.ROOT/('a'*40))
    def test_isolated_upper_bound_not_monthly_limit(self):
        params={'realm':'staging/finance','monthly':{'version':'cashneuro-staging-monthly/3','limitRub':None},
                'cost':{'price':{'currency':'RUB','inputRubPerMillion':'15.86','outputRubPerMillion':'61'}}}
        self.assertEqual(m.rate_quote(params),2225201920)
        params['cost']['price']['inputRubPerMillion']='1.00'
        with self.assertRaises(ValueError):m.rate_quote(params)
    def test_report_for_exact_synthetic_selection_not_amounts_only(self):
        labels=[str(i) for i in range(1,21)]
        class API:
            wrong=False
            def request(self,p,b):
                self_id=b['query']['filter']['metric']
                return {'operationIds':[str(i) for i in ([1,2,3,4,8] if self_id=='expenses' else [5,9] if not self.wrong else [5,10])]}
        api=API();sections=[]
        for metric,minor in [('expenses','610000'),('income','4530000')]:
            sections.append({'answer':{'query':{'metric':metric,'grouping':'none','filter':{'from':'2026-10-01','through':'2026-10-31'}},'analysis':{'value':minor}}})
        res={'result':{'status':'completed','replayed':False},'answer':{'report':{'sections':sections}}}
        oracle=lambda:m.assertions(api,res,labels,{'generation':'g','revision':'0'})
        self.assertTrue(all(c['ok'] for c in oracle()));api.wrong=True
        self.assertFalse(all(c['ok'] for c in oracle()))
    def test_no_fake_zero_on_uncertain_delivery(self):
        c=types.SimpleNamespace(account=None,query=lambda *a,**k:'')
        j={'request':'example','quote':'2225201920'}
        row={'billing':[],'modelCalls':None,'calls':0,'inputTokens':0,'outputTokens':0,'requestFound':False,'heldAtoms':'0','spentAtoms':'0'}
        for found,calls,expect in [(False,None,None),(True,0,'0')]:
            row.update(requestFound=found,modelCalls=calls)
            with patch.object(m,'sql',return_value=json.dumps({'requests':[row]})):
                report=m.billing(c,{},'owner',j);self.assertEqual(report['finalConfiguredCostRub'],expect);self.assertFalse(report['providerExercised'])
if __name__=='__main__':unittest.main()
