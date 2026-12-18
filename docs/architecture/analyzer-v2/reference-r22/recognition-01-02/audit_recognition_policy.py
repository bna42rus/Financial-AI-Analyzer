#!/usr/bin/env python3
"""Design-only decision-table checks. No parser, model, execution or real data access."""
from dataclasses import dataclass, replace, asdict
import json, sys, unicodedata
from collections import Counter
from pathlib import Path

@dataclass(frozen=True)
class Case:
    origin: str = 'local'
    structure: bool = True
    grounding: bool = True
    covered: bool = True
    ownership: bool = True
    authorized: bool = True
    dependencies: bool = True
    meaning_resolved: bool = True
    projection_complete: bool = True
    full_catalog_checked: bool = True
    representable: bool = True
    confirmed_missing: bool = False
    material_ambiguity: bool = False
    user_information_needed: bool = False
    transport_ok: bool = True
    execution_available: bool = True

# These inputs stand for pre-established evidence, not flags supplied by the LLM.
# Statuses are conceptual branch outcomes, not proposed wire fields.
def decide(c: Case):
    if c.origin == 'model' and not c.transport_ok:
        return 'technical_block'
    if not c.authorized:
        return 'reject_access'
    if not all((c.structure, c.grounding, c.covered, c.ownership, c.dependencies)):
        return 'model_needed' if c.origin == 'local' else 'unresolved'
    if not c.meaning_resolved:
        return 'model_needed' if c.origin == 'local' else 'unresolved'
    if not c.projection_complete and not c.full_catalog_checked:
        return 'check_catalog'
    if not c.representable:
        return 'unsupported_structure' if c.full_catalog_checked else 'check_catalog'
    if c.confirmed_missing or c.material_ambiguity:
        if c.user_information_needed:
            return 'clarify'
        return 'model_needed' if c.origin == 'local' else 'unresolved'
    # Execution readiness intentionally has no effect on recognition acceptance.
    return 'semantic_ready'

def eligible_parts(statuses, deps, shared_unresolved=False, independence_proven=True):
    if shared_unresolved or not independence_proven:
        return []
    # Fixed point: only proven tasks with all their prerequisites eligible. Cycles stay blocked.
    ready=set()
    while True:
        more={i for i,s in enumerate(statuses) if s=='semantic_ready' and set(deps.get(i,[])) <= ready}
        if more <= ready: return sorted(ready)
        ready |= more

base=Case()
fixtures=[
 ('complete_local',base,'semantic_ready'),
 ('complete_model',replace(base,origin='model'),'semantic_ready'),
 ('unknown_language_not_unsupported',replace(base,meaning_resolved=False),'model_needed'),
 ('local_dropped_condition',replace(base,covered=False),'model_needed'),
 ('model_dropped_negation',replace(base,origin='model',covered=False),'unresolved'),
 ('wrong_role_despite_number_match',replace(base,ownership=False),'model_needed'),
 ('model_wrong_role',replace(base,origin='model',ownership=False),'unresolved'),
 ('invented_rate',replace(base,origin='model',grounding=False),'unresolved'),
 ('unauthorized_dynamic_entity',replace(base,authorized=False),'reject_access'),
 ('unauthorized_model_entity',replace(base,origin='model',authorized=False),'reject_access'),
 ('missing_required_source_confirmed',replace(base,confirmed_missing=True,user_information_needed=True),'clarify'),
 ('missing_but_meaning_unresolved',replace(base,confirmed_missing=True,user_information_needed=True,meaning_resolved=False),'model_needed'),
 ('ambiguity_may_be_resolved_by_model',replace(base,material_ambiguity=True),'model_needed'),
 ('model_resolved_meaning_no_question',replace(base,origin='model'),'semantic_ready'),
 ('model_ambiguity_requires_user',replace(base,origin='model',material_ambiguity=True,user_information_needed=True),'clarify'),
 ('ambiguous_model_no_user_evidence',replace(base,origin='model',material_ambiguity=True),'unresolved'),
 ('projection_gap',replace(base,origin='model',projection_complete=False,full_catalog_checked=False),'check_catalog'),
 ('projection_gap_recovered',replace(base,origin='model',projection_complete=False,full_catalog_checked=True),'semantic_ready'),
 ('false_unsupported_from_projection',replace(base,origin='model',representable=False,projection_complete=False,full_catalog_checked=False),'check_catalog'),
 ('verified_unrepresentable',replace(base,origin='model',representable=False),'unsupported_structure'),
 ('unimplemented_executor_still_meaningful',replace(base,execution_available=False),'semantic_ready'),
 ('unimplemented_executor_model',replace(base,origin='model',execution_available=False),'semantic_ready'),
 ('invalid_local_schema',replace(base,structure=False),'model_needed'),
 ('invalid_model_schema',replace(base,origin='model',structure=False),'unresolved'),
 ('local_lost_dependency',replace(base,dependencies=False),'model_needed'),
 ('model_lost_dependency',replace(base,origin='model',dependencies=False),'unresolved'),
 ('transport_failure_not_missing_user',replace(base,origin='model',transport_ok=False,confirmed_missing=True,user_information_needed=True),'technical_block'),
 ('transport_failure_not_unsupported',replace(base,origin='model',transport_ok=False,representable=False),'technical_block'),
 ('unresolved_scope_not_clarification',replace(base,ownership=False,material_ambiguity=True,user_information_needed=True),'model_needed'),
]
checks=[]
def check(name, actual, expected):
    checks.append(dict(name=name,actual=actual,expected=expected,passed=actual==expected))
for name,c,want in fixtures: check(name,decide(c),want)
# Systematically verify that a missing grounding invariant cannot result in acceptance.
for origin in ['local','model']:
    for prop in ['structure','grounding','covered','ownership','authorized','dependencies','meaning_resolved']:
        check(f'nonacceptance_{origin}_{prop}',decide(replace(base,origin=origin,**{prop:False}))=='semantic_ready',False)
check('independent_part_retained',eligible_parts(['semantic_ready','unresolved'],{}),[0])
check('dependent_part_blocked',eligible_parts(['unresolved','semantic_ready'],{1:[0]}),[])
check('transitive_dependency_blocked',eligible_parts(['unresolved','semantic_ready','semantic_ready'],{1:[0],2:[1]}),[])
check('ordered_dependency_ready',eligible_parts(['semantic_ready','semantic_ready','semantic_ready'],{0:[2],2:[1]}),[0,1,2])
check('shared_condition_blocks',eligible_parts(['semantic_ready','semantic_ready'],{},shared_unresolved=True),[])
check('unknown_independence_blocks',eligible_parts(['semantic_ready','unresolved'],{},independence_proven=False),[])
check('cycle_blocks',eligible_parts(['semantic_ready','semantic_ready'],{0:[1],1:[0]}),[])
check('unavailable_ref_blocks',eligible_parts(['semantic_ready'],{0:[1]}),[])

# Existing dictionary, not manufactured NLP inputs.
d,a=map(lambda p:json.loads(Path(p).read_text()),sys.argv[1:3])
entries=d['entries']
norm=lambda s:' '.join(unicodedata.normalize('NFKC',s).casefold().replace('ё','е').split())
forms=Counter(norm(f) for e in entries for f in e['forms'])
keys=[(e['target']['kind'],e['target']['key']) for e in entries]
check('dictionary_version',d['version'],'cashneuro-semantic-lexicon-draft/4')
check('dictionary_unique_targets',len(set(keys)),len(keys))
check('dictionary_actions',sorted(k for t,k in keys if t=='action'),['compute','explain','propose_change','read','solve'])
check('dictionary_kind_count',len(set(t for t,k in keys)),13)
check('dictionary_entries',len(entries),a['after']['entries'])
check('dictionary_form_links',sum(forms.values()),a['after']['formLinks'])
check('dictionary_unique_forms',len(forms),a['after']['uniqueNormalizedForms'])
check('dictionary_ambiguous_forms',sum(n>1 for n in forms.values()),a['after']['ambiguousForms'])
check('dictionary_previous_checks',a['checksPassed'],a['checksTotal'])
check('dictionary_source_baseline',d['sourceBaseline'],a['baseline'])
check('legacy_projection_exists','legacyPolicy' in a['projectionPolicy'],True)
check('role_projection_exists','rolePolicy' in a['projectionPolicy'],True)
result={'status':'design_policy_fixture_check_only','checksPassed':sum(c['passed'] for c in checks),'checksTotal':len(checks),'checks':checks,'limitations':['Input features are pre-established fixtures; no text interpretation or model validation is implemented.','No claim of runtime compatibility, actual semantic coverage, latency or cost.','No paid model calls.']}
Path(sys.argv[3]).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(f"{result['checksPassed']}/{result['checksTotal']} PASS")
assert result['checksPassed']==result['checksTotal']
