"""Separate diagnostic root action. No normal/legacy permit is constructed
or published. Targeted state may not be opened as an ordinary trial."""
import datetime as dt,fcntl,hashlib,http.client,json,os,re
from pathlib import Path
TARGET='cashneuro-agent-targeted-diagnostic/1'
def adapter(m,a):
 m.need(m.q==m.RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and not m.hotfix and not m.installed,'TARGET_CURRENT_RELEASE_REQUIRED')
 matrix23=a.package=='matrix-v1';recipe22=a.package=='recipe-v1';format21=a.package=='format-v1';choice20=a.package=='choice-v1';audit19=a.package=='audit-v1';prism18=a.package=='prism-v1';atlas17=a.package=='atlas-v1';calendar16=a.package=='calendar-v1';scope15=a.package=='scope-v1';typed14=a.package=='typed-v1';memory13=a.package=='memory-v1';context12=a.package=='context-v1';independent=a.package=='independent-v1';evlane=a.package=='evidence-v1';authority=a.package=='authority-v1';route=a.package in ('route-v1','authority-v1','evidence-v1','independent-v1','context-v1','memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1');field=a.package=='field-v1';broad=route or field or a.package=='advice-v1'
 gate=m.load(m.q.with_name('registered_target_gate.py' if broad else 'target_gate.py'))
 version=gate.spec(a.package)[2] if broad else gate.VERSION
 expected_tests=len(gate.spec(a.package)[0]) if broad else 5
 def verify(tap,cases):
    return gate.verify(tap,cases,a.package) if broad else gate.verify(tap,cases)
 class Target(m.Native):
    def grade_response(self,case,ix,turn,obs):
        if route:return m.load(m.q.with_name('matrix23.py' if matrix23 else 'recipe22.py' if recipe22 else 'format21.py' if format21 else 'choice20.py' if choice20 else 'audit19.py' if audit19 else 'prism18.py' if prism18 else 'atlas17.py' if atlas17 else 'calendar16.py' if calendar16 else 'scope15.py' if scope15 else 'typed14.py' if typed14 else 'memory13.py' if memory13 else 'context12.py' if context12 else 'independent11.py' if independent else 'reason10.py' if evlane else 'authority09.py' if authority else 'route08.py')).grade(case,ix,turn,obs)
        if field:return m.load(m.q.with_name('field07.py')).grade(case,ix,turn,obs)
        m.need(broad and a.trial in ('diag-advice-04','diag-advice-05','diag-advice-06'),'AGENT_TARGETED_SCOPE_DENIED')
        if getattr(self,'recoveryOld',None) and case=='deadline-gap':
            m.need(ix==1 and turn==next(c for c in self.cases['goal_history'] if c['id']==case)['turns'][1],'AGENT_RECOVERY_SUFFIX_CHANGED')
            ix=2
        orig=m.core.grade(turn,obs);r=dict(**orig,case=case,turn=ix,observed=obs)
        if a.trial=='diag-advice-06':
            failed,review=m.load(m.q.with_name('advice_quality.py')).focused_grade(case,ix,r)
            return {**orig,'originalStatus':orig['status'],'status':'FAIL' if failed else 'REVIEW' if review else 'PASS','packageFailed':failed,'semanticReview':review}
        failed=m.load(m.q.with_name('advice_quality.py')).broad_grade(case,ix,r,version=5 if a.trial=='diag-advice-05' else 4)
        return {**orig,'originalStatus':orig['status'],'status':'FAIL' if failed else 'PASS','packageFailed':failed}
    def node(self,mode,obj):
        return super().node({'draft':'targeted-draft','report':'targeted-report'}.get(mode,mode),obj)
    def emit(self,r):
        if getattr(self,'recoveryOld',None) or a.trial in ('diag-advice-06','diag-field-07','diag-route-08','diag-authority-09','diag-evidence-10','diag-independent-11','diag-context-12','diag-memory-13','diag-typed-14b','diag-scope-15','diag-calendar-16','diag-atlas-17','diag-prism-18','diag-audit-19','diag-choice-20','diag-format-21','diag-recipe-22','diag-matrix-23'):
            o=r['observed'];return m.show({'case':r['case'],'turn':2 if getattr(self,'recoveryOld',None) and r['case']=='deadline-gap' else r['turn'],'status':r['status'],'calls':o['calls'],'spentRub':str(m.core.D(o['spentAtoms'])/m.core.ATOM),'privateAnswerSaved':True})
        return super().emit(r)
    def wait_matrix_window(self,count):
        # Real POST route admits 10/minute on loopback. No retries, changes to
        # rate limits, or reservation based on expected provider latency.
        import time
        m.need(matrix23,'AGENT_MATRIX_SCOPE_CHANGED');slots=getattr(self,'_matrix_posts',[]);now=time.monotonic();wait=m.load(m.q.with_name('matrix23b.py')).wait_seconds(slots,now,count)
        if wait>0:m.show(dict(phase='MATRIX_WAITING_FOR_HTTP_WINDOW',seconds=round(wait,1),paidCallsAdded=0));time.sleep(wait)
        m.need(not self.cancelled(),'AGENT_PAUSED');self.active()
    def capacity(self,ds,remaining):
        base=super().capacity(ds,remaining)
        if matrix23:
            mod=m.load(m.q.with_name('matrix23.py'));headroom=mod.grant_room(m.core.atoms(a.max_rub),self.state['jobs'])
            if headroom<6*int(self.node('unit',dict(price=self.price))['quoteAtoms']):m.show(dict(phase='OWNER_RESERVE_HEADROOM',wholeKopeckAtoms=str(headroom),paidCallsAdded=0))
            base=min(base,headroom)
        if not broad:return base
        # A diagnostic grant binds at most four requests. Constrain planning
        # as well as root publication without changing the historical executor.
        return min(base,((7 if ds=='standard_ledger' and 'distant-deposit' in remaining else 4) if memory13 or typed14 else 4 if scope15 else 2 if matrix23 or recipe22 or format21 or choice20 else 3 if route else 2 if field else 4)*a.slots*int(self.node('unit',dict(price=self.price))['quoteAtoms']))
    def inventory(self,ds,**scope):
        if ds=='empty_workspace' and getattr(self,'retainedCampaign',None):scope['retainedCampaign']=self.retainedCampaign
        return super().inventory(ds,**scope)
    def check_proof(self,h):
        m.need(type(h)is str and re.fullmatch('[a-f0-9]{64}',h),'AGENT_TARGETED_PROOF_REQUIRED')
        raw=m.read(m.PERMITS/('agent-targeted-proof-'+h+'.json'),16384);p=json.loads(raw)
        m.need(m.sha(raw)==h and p['version']==version and p['releaseSha']==self.a.sha and p['sourceSha256']==self.source and p['manifestSha256']==self.meta['manifestSha256'] and p['tests']==expected_tests and p['paidProviderCalls']==0 and p['formalAcceptance'] is False and p['method']=='isolated-loopback-pg18-synthetic' and re.fullmatch('[a-f0-9]{64}',p['testLogSha256']),'AGENT_TARGETED_PROOF_INVALID')
        if route or field:m.need(p.get('questionCorpusSha256')==self.meta['questionCorpusSha256'],'AGENT_FIELD_CORPUS_CHANGED')
        age=dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(p['completedAt']);m.need(dt.timedelta()<=age<dt.timedelta(days=1),'AGENT_TARGETED_PROOF_EXPIRED')
        log=m.read(m.STATE/a.sha/('targeted-log-'+p['testLogSha256']+'.json'));tap=json.loads(log)['tap'].encode()
        m.need(m.sha(tap)==p['testLogSha256'] and verify(tap,self.cases)==p['rows'],'AGENT_TARGETED_TRANSCRIPT_INVALID')
        return h
    def evidence(self,preferred=None):
        self.active();directory=m.private(m.private(m.STATE)/a.sha);marker=directory/('targeted-proof-index.json' if a.package=='smoke-v1' else 'targeted-matrix-proof-index.json' if matrix23 else 'targeted-recipe-proof-index.json' if recipe22 else 'targeted-format-proof-index.json' if format21 else 'targeted-choice-proof-index.json' if choice20 else 'targeted-audit-proof-index.json' if audit19 else 'targeted-prism-proof-index.json' if prism18 else 'targeted-atlas-proof-index.json' if atlas17 else 'targeted-calendar-proof-index.json' if calendar16 else 'targeted-scope-proof-index.json' if scope15 else 'targeted-typed-proof-index.json' if typed14 else 'targeted-memory-proof-index.json' if memory13 else 'targeted-context-proof-index.json' if context12 else 'targeted-independent-proof-index.json' if independent else 'targeted-evidence-proof-index.json' if evlane else 'targeted-authority-proof-index.json' if authority else 'targeted-route-proof-index.json' if route else 'targeted-field-proof-index.json' if field else 'targeted-advice-proof-index.json')
        fd=os.open(directory/'targeted-proof.lock',os.O_CREAT|os.O_NOFOLLOW|os.O_RDWR,0o600)
        try:
            try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:raise ValueError('TARGET_TESTS_ALREADY_RUNNING')
            if preferred:return self.check_proof(preferred)
            if marker.exists():
                h=json.loads(m.read(marker))['proof']
                try:return self.check_proof(h)
                except ValueError as e:
                    if str(e)!='AGENT_TARGETED_PROOF_EXPIRED' or a.mode!='prepare-fixtures' and not (a.trial in ('diag-advice-06','diag-field-07','diag-route-08','diag-authority-09','diag-evidence-10','diag-independent-11','diag-context-12','diag-memory-13','diag-typed-14b','diag-scope-15','diag-calendar-16','diag-atlas-17','diag-prism-18','diag-audit-19','diag-choice-20','diag-format-21','diag-recipe-22','diag-matrix-23') and a.mode=='run' and not self.file.exists()):raise
            m.need(a.mode=='prepare-fixtures' or getattr(a,'recover',False) or a.trial in ('diag-advice-06','diag-field-07','diag-route-08','diag-authority-09','diag-evidence-10','diag-independent-11','diag-context-12','diag-memory-13','diag-typed-14b','diag-scope-15','diag-calendar-16','diag-atlas-17','diag-prism-18','diag-audit-19','diag-choice-20','diag-format-21','diag-recipe-22','diag-matrix-23') and a.mode=='run','AGENT_TARGETED_PROOF_REQUIRED')
            m.show({'phase':'RUNNING_ISOLATED_TARGETED_TESTS','package':a.package,'registeredTurns':(36 if matrix23 else 6 if recipe22 or format21 or choice20 else 17 if audit19 else 20 if prism18 else 22 if atlas17 or calendar16 else 15 if scope15 else 21 if typed14 else 20 if memory13 else 14 if context12 else 24 if independent else 8 if evlane else 11 if authority else 21 if route else 8 if field else 28 if broad else 14),'paidCalls':0,'formalAcceptance':False})
            tap,p=gate.isolated(self);self.active()
            m.write(directory/('targeted-log-'+p['testLogSha256']+'.json'),{'tap':tap.decode()},True)
            raw=(json.dumps(p,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n').encode();h=m.sha(raw)
            m.write(m.PERMITS/('agent-targeted-proof-'+h+'.json'),p,True,True)
            self.check_proof(h);m.write(marker,{'proof':h});return h
        finally:os.close(fd)
    def prepare(self,j,picks):
        if matrix23:self.wait_matrix_window(sum(len(c['ids']) for c in j['chats']))
        if j.get('suffix'):
            return m.load(m.q.with_name('recovery05.py')).prepare_suffix(m,self,j,picks)
        return super().prepare(j,picks)
    def send(self,j,c,id,t):
        if matrix23:
            import time
            now=time.monotonic();self._matrix_posts=[s for s in getattr(self,'_matrix_posts',[]) if now-s<61]+[now]
        if j.get('suffix'):
            m.need(getattr(a,'recover',False),'AGENT_RECOVERY_SCOPE_DENIED')
            m.load(m.q.with_name('recovery05.py')).check_prefix(m,self,self.recoveryOld,j['suffix'])
        return super().send(j,c,id,t)
    def publish(self,j):
        self.active();m.need(not self.cancelled(),'AGENT_PAUSED');self.check_proof(self.state['evidence'])
        p=j['permit'];ds=j['ds'];owner=self.owners.get(ds) or self.resolve(ds)
        picks=[next(s for s in self.cases[ds] if s['id']==name) for name in j['cases']]
        if j.get('suffix'):
            m.need(getattr(a,'recover',False) and j['cases']==['deadline-gap'] and j['suffix']['offset']==1,'AGENT_RECOVERY_SCOPE_DENIED')
            picks=[{**picks[0],'turns':picks[0]['turns'][1:]}]
        m.core.validate_root_plan(p,j,self.state,self.price,self.unit,picks,self.state['fixtures'][ds],owner,dt.datetime.now(dt.timezone.utc),targeted=True)
        m.need(p['version']==TARGET and all(not os.path.lexists(m.PERMITS/(s+j['run']+e)) for s,e in [('authorization-','.json'),('agent-authorization-','.json'),('paused-','')]),'AGENT_DIAGNOSTIC_GRANT_COLLISION')
        m.write(m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),p,True,True)
    def http(self,j,path,body=None):
        if path!='/finance/analyzer-task':return super().http(j,path,body)
        m.need(self.a.mode=='run' and self.a.confirm=='targeted-'+self.a.package and j['state']=='approved' and self.state['jobs'] and j in self.state['jobs'] and body['id'] in j['turns'] and j['turns'][body['id']]=={'status':'send_requested'} and j['permit']['version']==TARGET,'AGENT_TARGETED_REQUEST_NOT_AUTHORIZED')
        ds=j['ds'];self.resolve(ds);acc=self.accounts[ds];jar=self.cookies.setdefault(ds,{})
        if not jar:
            def req(path,method):return self.bridge.bridge_http({'op':'http','method':method,'path':path},j['run'],set(),acc,jar,lambda _:m.need(False,'AGENT_SYNTHETIC_LOGIN_ONLY'))
            m.need(req('/auth/sign-in/email','POST')['status']==200 and json.loads(req('/session','GET')['body']).get('email','').lower()==acc['email'].lower(),'AGENT_SYNTHETIC_SESSION_CHANGED')
        # Fixed direct connection; no configurable host/path/forwarded headers,
        # no automatic redirect or send retry; journal already fsynced by core.
        conn=http.client.HTTPConnection('127.0.0.1',3000,timeout=180)
        try:
            conn.request('POST','/finance/analyzer-targeted-smoke',body=json.dumps(body).encode(),headers={'Content-Type':'application/json','Origin':'https://test.cashneuro.ru','Cookie':'; '.join(jar.values()),'X-CashNeuro-Agent-Targeted-Run':j['run']})
            r=conn.getresponse();b=r.read(1000001);m.need(len(b)<=1000000 and r.status==200,'AGENT_TARGETED_HTTP_NOT_CONFIRMED_NO_RESEND');return json.loads(b)
        finally:conn.close()
 return Target(a)
