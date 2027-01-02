"""A read-only observer for the detached T14 unit. No start/stop, DB or HTTP."""
import json, os, re, subprocess, sys, time
from pathlib import Path
RELEASES=Path('/srv/cashneuro/staging/backend-releases')
LANES={'matrix':('matrix-v1','diag-matrix-23',36,'MATRIX_READY'),'recipe':('recipe-v1','diag-recipe-22',6,'RECIPE_READY'),'format':('format-v1','diag-format-21',6,'FORMAT_READY'),'choice':('choice-v1','diag-choice-20',6,'CHOICE_READY'),'audit':('audit-v1','diag-audit-19',17,'AUDIT_READY'),'prism':('prism-v1','diag-prism-18',20,'PRISM_READY'),'typed':('typed-v1','diag-typed-14b',21,'TYPED_READY'),'scope':('scope-v1','diag-scope-15',15,'SCOPE_READY'),'calendar':('calendar-v1','diag-calendar-16',22,'CALENDAR_READY'),'atlas':('atlas-v1','diag-atlas-17',22,'ATLAS_READY')}
def unit_name(lane,sha):
 if lane not in LANES or not re.fullmatch('[a-f0-9]{40}',sha):raise ValueError('WATCH_LANE')
 return 'cashneuro-advice-'+lane+'-'+sha[:12]+'.service'
def inspect(run,unit):
 r=run(['/usr/bin/systemctl','show','--no-pager','-p','ActiveState','-p','InvocationID',unit])
 props=dict(l.split('=',1) for l in r.stdout.splitlines() if '=' in l)
 return props.get('ActiveState','inactive'),props.get('InvocationID') or ''
def watch(sha,started,run,nap,now,report,out,deadline=86400,lane='typed'):
 if not re.fullmatch('[a-f0-9]{40}',sha):raise ValueError('TYPED_INVALID_RELEASE')
 if lane not in LANES:raise ValueError('WATCH_LANE')
 unit=unit_name(lane,sha);origin=now();cursor=None;seen=set();turns=set();total=LANES[lane][2];final=None;failed=None;inactive=0;inv=''
 out('Испытания выполняются на сервере. Окно можно закрыть: это не остановит прогон.')
 while now()-origin<=deadline:
  state,latest=inspect(run,unit)
  if latest and re.fullmatch('[0-9a-f]{32}',latest):inv=latest
  # Same-batch reconnection: journal seek by invocation when available (do
  # not hide preceding results), otherwise by launch time for collected units.
  cmd=['/usr/bin/journalctl','--no-pager','-o','json','-u',unit]
  if inv:cmd+=['_SYSTEMD_INVOCATION_ID='+inv]
  if cursor:cmd+=['--after-cursor='+cursor]
  elif not inv:cmd+=['--since=@'+str(max(0,started-2))]
  r=run(cmd)
  if r.returncode:out('Не удалось прочитать журнал. Повторно запускать испытания не нужно.');return 2
  for line in r.stdout.splitlines():
   try:row=json.loads(line)
   except ValueError:continue
   n=row.get('__CURSOR');cursor=n or cursor
   if n in seen:continue
   if n:seen.add(n)
   msg=row.get('MESSAGE')
   if not isinstance(msg,str):continue
   try:d=json.loads(msg)
   except ValueError:continue
   if not isinstance(d,dict):continue
   if d.get('case') and d.get('turn'):
    turns.add((str(d['case']),d['turn']));out('  '+str(len(turns))+'/'+str(total)+' · '+str(d['case'])+' · '+str(d['turn'])+' · '+str(d.get('status'))+' · '+str(d.get('calls',0))+' выз. · '+str(d.get('spentRub','0'))+' ₽')
   elif d.get('phase')=='VERIFYING_PRIOR_MATRIX_HISTORY':out('Сверяем завершённые тесты и списания. Новых платных запросов пока нет.')
   elif d.get('phase')=='RUNNING_ISOLATED_TARGETED_TESTS':out('Проверка без провайдера: '+str(d.get('registeredTurns','?'))+' реплик.')
   elif d.get('phase')=='SYNTHETIC_CHATS_ARCHIVED':out('Архив '+str(d.get('dataset'))+': перенесено '+str(d.get('archivedNow'))+', удалено 0, свободно '+str(d.get('free'))+'.')
   elif d.get('phase')=='MATRIX_WAITING_FOR_HTTP_WINDOW':out('Пауза по частоте запросов: '+str(d.get('seconds'))+' с. Ничего не отправляем повторно.')
   elif d.get('phase')=='CHAT_ROOM':out('Чаты '+str(d.get('dataset'))+': свободно '+str(d.get('free'))+', нужно '+str(d.get('required'))+'.')
   elif d.get('phase')==LANES[lane][3]:total=d.get('turns',21);out('Готово к живому прогону: '+str(d.get('scenarios','?'))+' диалогов, '+str(d.get('turns','?'))+' реплик; предел '+str(d.get('capRub','?'))+' ₽.')
   elif d.get('status') in ('FINISHED','EXISTING_TRIAL_REPORT_ONLY_NO_RESEND','OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):
    final=d;out(json.dumps(d,ensure_ascii=False,separators=(',',':')))
   elif d.get('status')=='STOP_NO_BLIND_RETRY' or d.get('campaignStatus')=='STOP_NO_BLIND_RETRY':failed=d;out(json.dumps(d,ensure_ascii=False,separators=(',',':')))
  inactive=inactive+1 if state not in ('active','activating','reloading','deactivating') else 0
  if inactive>=2:
   if final is not None and failed is None:
    code=report(sha)
    if code:return code
    if final.get('status') in ('OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):return 4
    return 3 if final.get('failedTurns',0) or final.get('dependentNotSent',0) else 0
   out('Служба остановилась без подтверждённого завершения. Не отправляйте запросы повторно; проверьте журнал: '+unit);return 2
  nap(1.5)
 out('Наблюдение завершено по времени; серверная служба не остановлена.');return 2
def main():
 if len(sys.argv)==4 and sys.argv[1]=='--unit':
  try:print(unit_name(sys.argv[3],sys.argv[2]));return 0
  except ValueError:return 2
 lane=sys.argv[3] if len(sys.argv)==4 else 'typed'
 if len(sys.argv) not in (3,4) or lane not in LANES or not re.fullmatch('[0-9]{1,13}',sys.argv[2]) or not re.fullmatch('[a-f0-9]{40}',sys.argv[1]):return 2
 sha=sys.argv[1];repo=RELEASES/sha;folder=repo/'tools/financial-agent-native'
 if Path(__file__).resolve()!=folder/'watch-typed.py' or os.geteuid()!=0:return 2
 print_now=lambda x:print(x,flush=True)
 def report(s):
  print_now('Подробные ответы и фактические расходы (чтение без повторной отправки):')
  return subprocess.run(['/usr/bin/python3','-IB',str(folder/'quality-report.py'),s,*LANES[lane][:2]],check=False).returncode
 def run(cmd):return subprocess.run(cmd,capture_output=True,text=True,timeout=20,check=False)
 try:return watch(sha,int(sys.argv[2]),run,time.sleep,time.monotonic,report,print_now,lane=lane)
 except (BrokenPipeError,KeyboardInterrupt):return 0
 except (subprocess.TimeoutExpired,OSError,ValueError):print_now('Ошибка наблюдения; серверная служба не изменялась.');return 2
if __name__=='__main__':sys.exit(main())
