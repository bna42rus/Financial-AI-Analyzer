"""Retire only retained-and-reconciled, operator-created staging conversations.
Never delete personal data, alter old receipts, create a user or dispatch HTTP."""
import json,os,re,subprocess
OLD='7458e02afd1c956ae089d4496856d969634573bf'
SETS=('standard_ledger','credit_ledger')
def wait_seconds(stamps,now,count=1):
 if count not in (1,2):raise ValueError('AGENT_MATRIX_SIZE_CHANGED')
 kept=[s for s in stamps if now-s<61]
 return max(0,61-(now-kept[len(kept)+count-10])) if len(kept)+count>9 else 0
def unchanged(m,io):
 m.need(not os.path.lexists(m.STATE/OLD/'matrix-v1/diag-matrix-23/campaign.json'),'AGENT_M23_ALREADY_EXISTS_NO_RESEND')
 for f in m.PERMITS.glob('agent-targeted-authorization-*.json'):
  v=json.loads(m.read(f,65536));m.need(v.get('releaseSha')!=OLD,'AGENT_M23_GRANT_ALREADY_EXISTS_NO_RESEND')
def collect(j,r):
 ds=j['ds'];p=j['permit']
 if ds not in SETS or j['state']!='closed' or p['dataset']!=ds or r['heldAtoms']!='0' or r['projectHeldAtoms']!='0':return []
 wanted={v['id']:v for v in p['requests']};got={v['id']:v for v in r['results']};out=[]
 for c in j['chats']:
  ids=c['ids'];key=c['id'];epoch=c['epoch']
  if ids and len(ids)==len(set(ids)) and all(i in wanted and i in got and (wanted[i]['chatId'],wanted[i]['chatEpoch'],got[i]['state'])==(key,epoch,'reconciled') and not got[i].get('hasProposal') for i in ids):
   out.append(dict(ds=ds,owner=p['userId'],chat=key,epoch=epoch,run=p['runId'],campaign=p['campaignId'],rel=p['releaseSha'],ids=ids))
 return out
def audit_previous(m,io,prior,callback):
 # Capture only proof from the normal full chain while it verifies all identity,
 # retired grants, exact original tasks, epoch, prices and settled reservations.
 real=io.report;pool={};hashes={}
 def capture(j):
  r=real(j)
  for c in collect(j,r):
   key=c['chat'];m.need(key not in pool or pool[key]==c,'AGENT_MATRIX_ARCHIVE_ID_COLLISION')
   pool[key]=c;hashes[key]=(j,m.sha(json.dumps(r,sort_keys=True,separators=(',',':')).encode()))
  return r
 io.report=capture
 try:result=callback()
 finally:io.report=real
 io.matrixCandidates=pool;io.matrixEvidence=hashes
 return result
def run_archive(cmd,sql):
 r=subprocess.run(cmd,input=sql,text=True,capture_output=True,timeout=70)
 if r.returncode:
  match=re.search(r'ERROR:\s+(AGENT_[A-Z_]{3,75})(?:\s|$)',r.stderr)
  raise ValueError(match.group(1) if match else 'AGENT_MATRIX_ARCHIVE_DATABASE_NOT_CONFIRMED')
 return r.stdout
def archive(m,io,rooms):
 unchanged(m,io);io.active()
 need=m.need;seals={};owners={k:io.resolve(k) for k in ('goal_history',*SETS)}
 need(len(set(owners.values()))==3,'AGENT_MATRIX_OWNERS_NOT_DISTINCT')
 for ds in SETS:
  proof=io.node('renew',dict(userId=owners[ds],dsn=io.env['DATABASE_URL'],source=io.source,dataset=ds));v=proof['fresh']
  need(v['userId']==owners[ds] and v['sourceSha256']==io.source and v['snapshotSha256']==proof['oldHash'] and len(v['labels'])==(20 if ds=='standard_ledger' else 2),'AGENT_FROZEN_DATASET_CHANGED')
  seals[ds]={'generation':v['generation'],'revision':v['revision']}
 io.inventory('goal_history',remainingIds=[c['id'] for c in io.cases['goal_history']]);s=io.snap['goal_history'];seals['goal_history']={'generation':s['generation'],'revision':s['dataRevision']}
 pool=io.matrixCandidates;chats=[v for v in pool.values() if v['owner']==owners[v['ds']]]
 need(all(0<=rooms[d]['used']<=100 for d in rooms) and all(sum(v['ds']==d for v in chats)>=max(0,rooms[d]['used']+n-100) for d,n in zip(SETS,(9,7))),'AGENT_INSUFFICIENT_COMPLETED_SYNTHETIC_CHATS')
 payload=dict(version='matrix23b/1',owners=owners,seals=seals,chats=chats)
 raw=m.read(m.q.with_name('matrix23b-archive.sql'),16384).decode();need(raw.count('__PAYLOAD_HEX__')==1,'AGENT_MATRIX_ARCHIVE_BOUNDARY')
 sql=raw.replace('__PAYLOAD_HEX__',json.dumps(payload,separators=(',',':')).encode().hex())
 io.active();db=io.diag.database();r=json.loads(run_archive(['/usr/bin/docker','exec','-i',db,'sh','-c','exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],sql))
 seen=set()
 for ds,lim in zip(SETS,(9,7)):
  ids=r[ds];need(type(ids) is list and len(ids)<=lim and len(ids)==len(set(ids)) and all(i in pool and pool[i]['ds']==ds for i in ids),'AGENT_MATRIX_ARCHIVE_OUTPUT')
  for i in ids:
   j,h=io.matrixEvidence[i]
   if j['run'] in seen:continue
   seen.add(j['run']);after=io.report(j);need(m.sha(json.dumps(after,sort_keys=True,separators=(',',':')).encode())==h,'AGENT_MATRIX_HISTORICAL_PROOF_CHANGED')
  room=io.chat_room(ds);need(room['pending']==room['holds']==0 and 100-room['used']>=lim,'AGENT_MATRIX_ARCHIVE_NOT_READY')
  m.show({'phase':'SYNTHETIC_CHATS_ARCHIVED','dataset':ds,'archivedNow':len(ids),'free':100-room['used'],'deleted':0,'paidCallsAdded':0})
