"""Serialize the existing staging updater with past and concurrent diagnostic campaigns.
No money, postgres, journal writes or retries here. Caller already holds the native flock.
"""
import json,os,re,sys,subprocess
from pathlib import Path
M22='ada5cb1e3c1163e8d43a2d76b1f690b2750a1491'
def predecessor(state):
 old=state/'7458e02afd1c956ae089d4496856d969634573bf'/'matrix-v1/diag-matrix-23/campaign.json'
 if os.path.lexists(old):raise ValueError('AGENT_M23_ALREADY_EXISTS_NO_RESEND')
 marker=state/'active-trial.json';chosen=state/M22/'recipe-v1/diag-recipe-22/campaign.json'
 def local(p):
  if not p.is_file() or p!=p.resolve() or p.stat().st_size>3000000:raise ValueError('AGENT_PREDECESSOR_REVIEW_REQUIRED')
  return json.loads(p.read_bytes())
 if local(marker)!={'closed':True,'trialPath':str(chosen)}:raise ValueError('AGENT_PRIOR_TRIAL_NOT_CLOSED_NO_UPDATE')
 s=local(chosen);expected=3
 if s.get('blocked') or not s.get('jobs') or any(j.get('state')!='closed' for j in s['jobs']):raise ValueError('AGENT_PRIOR_TRIAL_UNRECONCILED_NO_UPDATE')
 # M19 can close its global marker when a capacity guard trips. Never deploy over an unfinished campaign without review.
 if len(s.get('closed',{}))!=expected:raise ValueError('AGENT_M22_INCOMPLETE_NO_UPDATE')
 return chosen
if __name__=='__main__':
 if len(sys.argv)!=3 or not re.fullmatch('[0-9a-f]{40}',sys.argv[2]):raise SystemExit('AGENT_CHOICE_INSTALL_ARGUMENT')
 b=Path(sys.argv[1]);sha=sys.argv[2]
 active=subprocess.check_output(['/usr/bin/systemctl','show','--no-pager','-p','WorkingDirectory','--value','cashneuro-staging-api@finance.service'],text=True,timeout=10).strip()
 if active not in {f'/srv/cashneuro/staging/backend-releases/{v}/apps/api' for v in (M22,'7458e02afd1c956ae089d4496856d969634573bf')}:raise SystemExit('AGENT_MATRIX_INSTALL_BASE_CHANGED')
 unit=subprocess.run(['/usr/bin/systemctl','show','--no-pager','-p','ActiveState','-p','LoadState','cashneuro-advice-matrix-7458e02afd1c.service'],capture_output=True,text=True,timeout=10)
 status=dict(s.split('=',1) for s in unit.stdout.splitlines() if '=' in s)
 if unit.returncode not in (0,4) or status.get('ActiveState')!='inactive' or status.get('LoadState') not in ('not-found','loaded') or unit.returncode==4 and status.get('LoadState')!='not-found':raise SystemExit('AGENT_PRIOR_MATRIX_SERVICE_REVIEW_REQUIRED')
 for f in Path('/etc/cashneuro-analyzer-acceptance').glob('agent-targeted-authorization-*.json'):
  if f.is_symlink() or f.stat().st_size>65536 or json.loads(f.read_bytes()).get('releaseSha')=='7458e02afd1c956ae089d4496856d969634573bf':raise SystemExit('AGENT_M23_GRANT_ALREADY_EXISTS_NO_RESEND')
 try:prior=predecessor(Path('/var/lib/cashneuro-agent-native'))
 except (ValueError,OSError,KeyError) as e:raise SystemExit(str(e) if isinstance(e,ValueError) else 'AGENT_PREDECESSOR_UNAVAILABLE_NO_UPDATE')
 print('Предыдущий журнал закрыт. Финансовые квитанции будут независимо сверены перед первым запросом.',flush=True)
 os.execv('/usr/bin/python3',['python3','-B',str(b/'scripts/update-staging-release.py'),'--source',str(b),'--sha',sha,'--full-staging','--preserve-active-ai','--analyzer-next-all'])
