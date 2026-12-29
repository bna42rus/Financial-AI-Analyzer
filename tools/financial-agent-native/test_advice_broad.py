import json,re,runpy,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace
HERE=Path(__file__).resolve().parent
score=runpy.run_path(str(HERE/'advice_quality.py')); gate=runpy.run_path(str(HERE/'registered_target_gate.py'))
class Broad(unittest.TestCase):
 def test_registered_matrix_and_semantic_grade_require_source_and_units(self):
  sets=json.loads((HERE/'suites.json').read_text());v=score['EXPECT'];c=[c for ds in sets['broad'].values() for c in ds]
  self.assertEqual({k:len(rows) for k,rows in v.items()},{s['id']:len(s['turns']) for s in c})
  self.assertFalse({t['text'] for ds in sets['datasets'].values() for s in ds for t in s['turns']}&{t['text'] for s in c for t in s['turns']})
  o={'state':'reconciled','answer':'Сокращение составит 600 ₽.','facts':[{'value':'60000','unit':'money','sourceKind':'calculation','label':'Возможная экономия'}]};t={'observed':o,'status':'PASS'}
  self.assertEqual(score['broad_grade']('category-exclusions',2,t),[])
  o['facts'][0]['label']='Расходы до изменения';self.assertIn('reduction_600_not_remainder_or_base',score['broad_grade']('category-exclusions',2,t))
  o['advice']={'blocks':[{'kind':'recommendation','text':'Сверьте реальные условия снятия с договором.'}]};self.assertEqual(score['action_signal'](t),'action_in_body_review_relevance');o['advice']['blocks']=[];self.assertEqual(score['action_signal'](t),'human_review_no_identified_action')
 def test_exact_package_and_turns_in_tap(self):
  suites=json.loads((HERE/'suites.json').read_text());ds=gate['DS'];names,count,_=gate['spec']('advice-v1')
  self.assertEqual(count,28)
  expected=[[d,c['id'],i+1,gate['digest'](t['text'].encode())] for d in ds for c in suites['broad'][d] for i,t in enumerate(c['turns'])]
  log='\n'.join(['TAP version 13',*['ok '+str(i+1)+' - '+k for i,k in enumerate(names)],*['# AGENT_TARGETED_ROW '+json.dumps(v) for v in expected],'1..10','# tests 10','# pass 10','# fail 0','# cancelled 0','# skipped 0','# todo 0'])
  fixture=json.loads((HERE.parents[1]/'apps/api/test/fixtures/agent/advice01-synthetic-actions.json').read_bytes())
  log+='\n'+'\n'.join('# ADVICE_ORIGINAL_REPLAY '+json.dumps([r['case'],r['turn'],len(r['actions']),0]) for r in fixture)
  self.assertEqual(gate['verify'](log.encode(),suites['broad'],'advice-v1'),expected)
  for raw,selected in [(log.replace(expected[1][3],expected[0][3]),'broad'),(log,'datasets'),(log.replace('# pass 10','# pass 9'),'broad')]:
   with self.assertRaises(ValueError):gate['verify'](raw.encode(),suites[selected],'advice-v1')
