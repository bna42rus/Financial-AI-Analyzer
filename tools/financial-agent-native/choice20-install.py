"""Serialize the existing staging updater with past and concurrent diagnostic campaigns.
No money, postgres, journal writes or retries here. Caller already holds the native flock.
"""
import json,os,re,sys
from pathlib import Path
M18='eb0f7885fc36d8c5eb4a878b19320f0b96f60453';M19='9d08443a4d4aa281f5eb7d2f499f73963020e19e'
def predecessor(state):
 marker=state/'active-trial.json'
 older=state/M18/'prism-v1/diag-prism-18/campaign.json';newer=state/M19/'audit-v1/diag-audit-19/campaign.json'
 chosen=newer if os.path.lexists(newer) else older
 def local(p):
  if not p.is_file() or p!=p.resolve() or p.stat().st_size>3000000:raise ValueError('AGENT_PREDECESSOR_REVIEW_REQUIRED')
  return json.loads(p.read_bytes())
 if local(marker)!={'closed':True,'trialPath':str(chosen)}:raise ValueError('AGENT_PRIOR_TRIAL_NOT_CLOSED_NO_UPDATE')
 s=local(chosen);expected=9 if chosen==newer else 10
 if s.get('blocked') or not s.get('jobs') or any(j.get('state')!='closed' for j in s['jobs']):raise ValueError('AGENT_PRIOR_TRIAL_UNRECONCILED_NO_UPDATE')
 # M19 can close its global marker when a capacity guard trips. Never deploy over an unfinished campaign without review.
 if chosen==newer and len(s.get('closed',{}))!=expected:raise ValueError('AGENT_M19_INCOMPLETE_NO_UPDATE')
 return chosen
if __name__=='__main__':
 if len(sys.argv)!=3 or not re.fullmatch('[0-9a-f]{40}',sys.argv[2]):raise SystemExit('AGENT_CHOICE_INSTALL_ARGUMENT')
 b=Path(sys.argv[1]);sha=sys.argv[2]
 try:prior=predecessor(Path('/var/lib/cashneuro-agent-native'))
 except (ValueError,OSError,KeyError) as e:raise SystemExit(str(e) if isinstance(e,ValueError) else 'AGENT_PREDECESSOR_UNAVAILABLE_NO_UPDATE')
 print('Предыдущий журнал закрыт. Финансовые квитанции будут независимо сверены перед первым запросом.',flush=True)
 os.execv('/usr/bin/python3',['python3','-B',str(b/'scripts/update-staging-release.py'),'--source',str(b),'--sha',sha,'--full-staging','--preserve-active-ai','--analyzer-next-all'])
