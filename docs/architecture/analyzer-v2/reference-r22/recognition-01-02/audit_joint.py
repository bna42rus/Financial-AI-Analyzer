#!/usr/bin/env python3
"""Cross-block reference invariants, not a production language recognizer."""
import json,sys,itertools,hashlib,subprocess
from pathlib import Path
from literal_guard import scan,scalars
from word_numbers import scan_words
from decimal import Decimal
from audit_extraction import Index,utf16_offsets

ROOT=Path(__file__).parent
checks=[]
def check(name,actual,expected):checks.append({'name':name,'actual':actual,'expected':expected,'passed':actual==expected})
def nums(s):return [x['value'] for x in scan(s) if x['kind']=='decimal']
# Independent contrast fixtures (not generated from the scanner grammar).
for s,w in [('− 20', ['-20']),('-\u00a020',['-20']),('+ 2',['2']),('0',['0']),('1\u202f234\u202f567,89',['1234567.89']),('1e6',[]),('12/03/26',[]),('10/11',[]),('1.234,56',[]),('12 34',[]),('500 00',[]),('1 234 56',[]),('10-20',[]),('2026-10-01',[]),('31.02.2026',[]),('12:30',[]),('1’000',[]),('1_000',[]),('1\u200b000',[]),('1e6.5',[]),('±20',[]),('−−20',[]),('1 000,5',['1000.5']),('20 рублей и 20 дней',['20','20']),('2²',[]),('１２３',[]),('1' * 65,[]),('1.02',['1.02']),('12%',['12']),('200к',['200']),('10 - 20',['10','20'])]:check('literal:'+s,nums(s),w)
for s in ['− 20','12/03/26','1.234,56','10-20','2026-10-01','«123»','😀 1\u202f000','1e6','2²','10 - 20']:
    x=scan(s);b=s.encode('utf-16-le');check('roundtrip:'+s,all(b[2*v['span'][0]:2*v['span'][1]].decode('utf-16-le')==v['raw'] for v in x),True)
check('short_date_alternative',scan('1.02')[0]['alternatives'],['date_without_year'])
check('signed_whitespace_preserved',scan('− 20')[0]['raw'],'− 20')
check('binary_operator_preserved',any(x['kind']=='operator' for x in scan('10 - 20')),True)
check('quoted_not_free_scalar',scalars('«123»'),[])
check('signed_not_unconditional_scalar',scalars('− 20'),[])
check('adjacent_not_free_scalar',scalars('200к'),[])
check('invalid_date_reason',scan('31.02.2026')[0]['reason'],'invalid_date')
check('range_kept_atomic',scan('10-20')[0]['alternatives'],['range','expression'])
check('slash_kept_atomic',scan('12/03/26')[0]['reason'],'slash_compound')
check('separate_values_not_fabricated',scan('12 34')[0]['alternatives'],['separate_values','other_numeric_format'])

# Core gate on independent evidence results. These are fixture verdicts, not NLP.
# true / false / unknown / model_only: final two are not proof.
def gate(origin, schema, auth, catalog, representability, required_user, missing_data, proof, conflict, budget, technical):
    if technical:return 'technical_block'
    if auth=='false':return 'reject_access'
    if auth!='true':return 'resolve_access'
    if not schema:return 'model_needed' if origin=='local' and budget else 'unresolved'
    if conflict or proof=='false':return 'model_needed' if origin=='local' and budget else 'unresolved'
    # Need-user is separately established evidence; a proven ambiguity can be clarified even when full meaning is unknown.
    if required_user and proof in ('true','unknown'):
        if catalog!='complete':return 'check_catalog'
        if representability!='false':return 'clarify'
    if proof!='true' and origin=='local':return 'model_needed' if budget else 'unresolved'
    if proof=='unknown':return 'unresolved'
    if catalog!='complete':return 'check_catalog'
    if representability=='false':return 'unsupported_structure' if proof=='true' else 'unresolved'
    if representability!='true':return 'unresolved'
    if required_user and proof=='true':return 'clarify'
    # Model-only meaning is not verified; no free pass for unresolved material values/roles.
    if proof=='model_only':
        if required_user:return 'unresolved'
        return 'interpreted_needs_compilation'
    if missing_data:return 'ready_needs_data'
    return 'semantic_ready'

def G(**kw):
    v=dict(origin='local',schema=True,auth='true',catalog='complete',representability='true',required_user=False,missing_data=False,proof='true',conflict=False,budget=True,technical=False);v.update(kw);return gate(**v)
for k,v,w in [('proof','unknown','model_needed'),('proof','model_only','model_needed'),('proof','false','model_needed'),('auth','false','reject_access'),('auth','unknown','resolve_access'),('catalog','partial','check_catalog'),('representability','false','unsupported_structure'),('representability','unknown','unresolved'),('missing_data',True,'ready_needs_data'),('required_user',True,'clarify'),('technical',True,'technical_block'),('conflict',True,'model_needed')]:check('gate:'+k+':'+str(v),G(**{k:v}),w)
check('proven_local_ambiguity_clarify',G(proof='unknown',required_user=True),'clarify')
check('proven_model_ambiguity_clarify',G(origin='model',proof='unknown',required_user=True),'clarify')
check('missing_source_not_yet_proven',G(proof='unknown',required_user=True,catalog='partial'),'check_catalog')
check('contradiction_cannot_be_clarified_as_if_understood',G(proof='unknown',required_user=True,conflict=True),'model_needed')
check('model_only_not_verified',G(origin='model',proof='model_only'),'interpreted_needs_compilation')
check('model_unknown_not_ready',G(origin='model',proof='unknown'),'unresolved')
check('model_conflict_not_ready',G(origin='model',conflict=True),'unresolved')
check('no_model_budget_no_guess',G(proof='unknown',budget=False),'unresolved')
check('projection_gap_before_unsupported',G(catalog='partial',representability='false'),'check_catalog')
check('unknown_meaning_not_unsupported',G(proof='unknown',representability='false'),'model_needed')
check('model_only_not_confirmed_unsupported',G(origin='model',proof='model_only',representability='false'),'unresolved')
check('model_unknown_not_unsupported',G(origin='model',proof='unknown',representability='false'),'unresolved')
check('conflict_not_unsupported',G(origin='model',proof='true',conflict=True,representability='false'),'unresolved')
check('transport_not_user_error',G(origin='model',technical=True,required_user=True),'technical_block')
# exhaustive combinations: local verified admission requires proof, auth, schema, catalog and no conflict.
n=0;bad=[]
for origin,proof,auth,schema,catalog,rep,conflict,budget in itertools.product(['local','model'],['true','false','unknown','model_only'],['true','false','unknown'],[True,False],['complete','partial'],['true','false','unknown'],[True,False],[True,False]):
    n+=1;res=G(origin=origin,proof=proof,auth=auth,schema=schema,catalog=catalog,representability=rep,conflict=conflict,budget=budget)
    if res=='semantic_ready' and not (proof=='true' and auth=='true' and schema and catalog=='complete' and rep=='true' and not conflict):bad.append([origin,proof,auth,schema,catalog,rep,conflict,budget])
    if res=='unsupported_structure' and not (proof=='true' and auth=='true' and schema and catalog=='complete' and rep=='false' and not conflict):bad.append(['unsupported',origin,proof,auth,schema,catalog,rep,conflict,budget])
    if res=='interpreted_needs_compilation' and not(origin=='model' and proof=='model_only' and auth=='true' and schema and catalog=='complete' and rep=='true' and not conflict):bad.append(['model_only',origin,proof,auth,schema,catalog,rep,conflict,budget])
check('gate_exhaustive_safety_'+str(n),bad,[])

# Coverage is derived from immutable obligations and supported claim bindings, not input boolean from model.
# Synthetic facts about span, role and scope, independently supplied by the test fixture.
def coverage(obligations,claims,context=(),policies=()):
    def key(x):return (x['span'],x['role'],x['owner'],x['value'],x['scope'],x['unit'],x['polarity'],x['reference'])
    o={key(x) for x in obligations};c={key(x) for x in claims if x['origin']=='text'}
    duplicates=len(c)!=len([x for x in claims if x['origin']=='text'])
    trusted_context={key(x) for x in context};trusted_policies={key(x) for x in policies}
    extras=[x for x in claims if not (x['origin']=='text' or x['origin']=='verified_context' and key(x) in trusted_context or x['origin']=='registered_policy' and key(x) in trusted_policies)]
    return {'omitted':len(o-c),'invented':len(c-o)+len(extras),'duplicates':duplicates}
def fact(span,role,owner,value,scope='s1',origin='text',unit='',polarity='positive',reference=''):return dict(span=span,role=role,owner=owner,value=value,scope=scope,origin=origin,unit=unit,polarity=polarity,reference=reference)
a=fact('0:2','rate','deposit','15',unit='percent/year');b=fact('10:12','rate','loan','20',unit='percent/year');c=fact('20:25','exclude','report','restaurants',polarity='negative')
check('coverage_exact',coverage([a,b,c],[a,b,c]),{'omitted':0,'invented':0,'duplicates':False})
check('coverage_omitted_negation',coverage([a,b,c],[a,b]),{'omitted':1,'invented':0,'duplicates':False})
check('coverage_swapped_rates',coverage([a,b],[dict(a,owner='loan'),dict(b,owner='deposit')]),{'omitted':2,'invented':2,'duplicates':False})
check('coverage_invented_scope',coverage([a],[dict(a,scope='s2')]),{'omitted':1,'invented':1,'duplicates':False})
check('coverage_duplicate',coverage([a],[a,a]),{'omitted':0,'invented':0,'duplicates':True})
check('coverage_wrong_unit',coverage([a],[dict(a,unit='percent/month')]),{'omitted':1,'invented':1,'duplicates':False})
check('coverage_wrong_polarity',coverage([c],[dict(c,polarity='positive')]),{'omitted':1,'invented':1,'duplicates':False})
policy=fact('','currency','deposit','RUB',origin='registered_policy',reference='policy:currency:v1')
ctx=fact('','duration','deposit','12',origin='verified_context',unit='month',reference='task:7:rev3')
check('coverage_default_provenance',coverage([a],[a,policy],policies=[policy]),{'omitted':0,'invented':0,'duplicates':False})
check('coverage_default_invented',coverage([a],[a,dict(policy,origin='guess')]),{'omitted':0,'invented':1,'duplicates':False})
check('coverage_default_claim_without_verified_policy',coverage([a],[a,policy]),{'omitted':0,'invented':1,'duplicates':False})
check('coverage_context_verified',coverage([a],[a,ctx],context=[ctx]),{'omitted':0,'invented':0,'duplicates':False})
check('coverage_context_wrong_revision',coverage([a],[a,dict(ctx,reference='task:7:rev2')],context=[ctx]),{'omitted':0,'invented':1,'duplicates':False})
check('coverage_context_wrong_owner',coverage([a],[a,dict(ctx,owner='loan')],context=[ctx]),{'omitted':0,'invented':1,'duplicates':False})

# Real dictionary checks repeated using prior independent scripts, whose outputs are saved separately.
d=Path(sys.argv[1]);audit=Path(sys.argv[2]);out=Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
D=json.loads(d.read_text())
for phrase,expected in [
 ('два с половиной',['2.5']),('полтора',['1.5']),('полторы',['1.5']),('полутора',['1.5']),('полмиллиона',['500000']),('полтысячи',['500']),('полмиллиарда',['500000000']),('две тысячи пятьсот',['2500']),('две с половиной тысячи',['2500']),('пять целых две десятых',['5.2']),('двадцать пять тысяч',['25000']),('две тысячи два миллиона',[None]),('минус пятьдесят',['-50']),('2 тысячи 500',['2500']),('два с четвертью',['2.25']),('пятьдесят двадцать',[None]),('сто двадцать три',['123']),('сто одна тысяча пятьсот',['101500']),('два и три',['2','3']),('около миллиона',['1000000']),('два с половиной процента',['2.5']),('один миллион двести тысяч тридцать',['1200030']),('сто ноль',[None]),('ноль',['0']),('1e6 тысяч',[None]),('12 34 тысячи',[None]),('1.234,56 тысяч',[None]),('2² тысячи',[None]),('− 2 тысячи 500',['-2500']),('500 000 тысяч',['500000000']),('плюс -2 тысячи',[None]),('две с половиной тысячи пятьсот',[None]),('aдва',[]),('дваa',[]),('пять сотых',['0.05']),('десять тысяч тысяч',[None]),(' '.join(['один']*33),[None])]:
    found=scan_words(phrase,D);vals=[None if x['value'] is None else format(Decimal(x['value']).normalize(),'f') for x in found]
    check('word_number:'+phrase,vals,expected)
check('word_number:scale_consumed',scan_words('2 тысячи 500',D)[0]['consumedScale'],True)
check('word_number:ambiguous_short_date',scan_words('1.02 тысячи',D)[0]['formatAmbiguous'],True)
check('word_number:ambiguous_sign',scan_words('− 2 тысячи 500',D)[0]['formatAmbiguous'],True)
check('word_number:quoted',scan_words('«два миллиона»',D)[0]['quoted'],True)
check('word_number:utf16_span',scan_words('😀 две тысячи',D)[0]['span'],[3,13])
for script,args,name in [('audit_recognition_policy.py',[d,audit],'block1_original_checks.json'),('audit_extraction.py',[d],'block2_original_checks.json')]:
    subprocess.run([sys.executable,str(ROOT/script),*map(str,args),str(out/name)],check=True,capture_output=True,text=True)
    j=json.loads((out/name).read_text());a1=j.get('checksPassed',j.get('checks_passed'));a2=j.get('checksTotal',j.get('checks_total'));check('rerun:'+script,a1,a2)
result={'status':'design_reference_checks_only','dictionarySHA256':hashlib.sha256(d.read_bytes()).hexdigest(),'passed':sum(c['passed'] for c in checks),'total':len(checks),'gate_combinations':n,'checks':checks,'limitations':['Evidence objects and authorization verdicts are synthetic. No runtime NLP, actual model, DB, or complete parser.','The old scripts remain historical baselines; the new literal guard supersedes scalar handling in the design.','No paid calls.']}
(out/'joint_checks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(result['passed'],result['total']);print([x for x in checks if not x['passed']]);sys.exit(0 if result['passed']==result['total'] else 1)
