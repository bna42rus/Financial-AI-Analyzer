"""Campaign state machine. Only registered whole scenarios; no live I/O here."""
import datetime as dt, json, decimal, re, uuid
D=decimal.Decimal; ATOM=10**9
def need(test,code):
    if not test: raise ValueError(code)
def atoms(cap):
    need(type(cap)is str and re.fullmatch(r'(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?',cap) and 0<D(cap)<=1000,'AGENT_FINITE_OWNER_CAP_REQUIRED')
    return int(D(cap)*ATOM)
def grade(turn,ans):
    code=turn['expect'];a=ans.get('advice') or {};blocks=a.get('blocks',[]);text=ans.get('answer','').lower().replace('\xa0',' ').replace('\u202f',' ')
    checks={'published':ans.get('state')=='reconciled','question':ans.get('question')==turn['text'],'no_implicit_write':not ans.get('hasProposal',False)}
    if code=='deposit_1326_zero_calls':checks.update(ending=(ans.get('calculation') or {}).get('endingMinor')=='132600',serverOnly=ans.get('calls')==0)
    elif code=='food_threshold':
        q=ans.get('query') or {};checks.update(expenses=q.get('metric')=='expenses',bank=q.get('filter',{}).get('bankId')=='tbank',threshold=q.get('filter',{}).get('amountFrom')=='100001',amount=(ans.get('analysis') or {}).get('value')=='240000')
    elif code in ('six_million_95_months','mortgage_6500000'):
        exact=95 if code.startswith('six_') else 6500000
        # A wrong number elsewhere in prose does not satisfy this predicate.
        key='months' if exact==95 else 'money';cv=ans.get('calculation') or {};nf=ans.get('facts') or []
        seen=any(f.get('unit')==key and str(f.get('value'))==str(exact if exact==95 else exact*100) for f in nf)
        if exact==95:seen|=any(str(v.get('value'))=='95' and ('месяц' in v.get('label','').lower() or v.get('id')=='months') for v in cv.get('metrics',[]))
        else:seen|=str((cv.get('input') or {}).get('principalRubles','')).split('.')[0]==str(exact)
        checks['native_value_and_unit']=seen
    else:
        status=a.get('status');checks.update(agent=a.get('version')=='cashneuro-agent/1',result=status in ('complete','partial','clarify'),conclusion=any(b.get('kind')=='conclusion' and b.get('text') for b in blocks))
        if status=='clarify':checks['specific_question']='?' in text and code in ('unknown_income_or_plan','history_or_qualified_advice','useful_advice')
        else:
            checks['recommendation']=any(b.get('kind')=='recommendation' for b in blocks)
            if code=='housing_roles_advice':
                facts=ans.get('facts') or [];roles={f.get('field'):f.get('value') for f in facts if f.get('sourceKind')=='user' and f.get('unit')=='money'}
                checks['roles_exact']=all(roles.get(k)==v for k,v in {'targetRubles':'350000000','priceRubles':'1000000000','initialRubles':'5000000','monthlyIncomeRubles':'20000000','monthlyLivingRubles':'10000000'}.items())
                checks['baseline_months']='35 мес' in text and any(f.get('unit')=='months' and f.get('value')=='35' and f.get('sourceKind')=='calculation' for f in facts)
                checks['has_distinct_strategies']=sum(bool(re.search(p,text)) for p in (r'вклад|депозит',r'инвестиц|акци|облигац',r'сокра[тщ]|эконом',r'рост доход|заработ',r'накопительный сч[её]т'))>=2
            if code=='history_or_qualified_advice':
                checks['history_or_disclosed_gap']=any(t.get('tool') in ('analytics.cashflow','ledger.query','ledger.details','obligations.read','history.read') and t.get('state')=='done' for t in ans.get('toolSteps',[])) or status=='partial' or bool(a.get('unresolved')) or any(f.get('sourceKind')=='ledger' for f in ans.get('facts',[]))
            if code=='source_or_explicit_limitation':
                checks['verified_citation_or_explicit_gap']=any(s.get('url','').startswith('https://') and s.get('retrievedAt') for s in a.get('sources',[])) or ((status=='partial' or a.get('unresolved')) and bool(re.search(r'источник|ставк|услови',text)))
    return {'status':'PASS' if all(checks.values()) else 'FAIL','checks':checks,'quality':'HUMAN_REVIEW_REQUIRED' if a else 'NOT_APPLICABLE','webTransfers':sum(t.get('publicTransfers',0) for t in ans.get('toolSteps',[])),'formalAcceptance':False}
def new_state(sha,pkg,trial,cap,slots,ds,manifest,evidence):
    return {'version':'cashneuro-native-agent-campaign/1','sha':sha,'package':pkg,'trial':trial,'capRub':cap,'slots':slots,'datasets':ds,'manifest':manifest,'evidence':evidence,'jobs':[],'closed':{},'blocked':False}
def execute(st,suites,unit,io):
    cap=atoms(st['capRub']);maximum=unit*st['slots'];need(maximum>0,'AGENT_ZERO_QUOTE')
    usable=('PASS','REVIEW') if (st.get('trial'),st.get('package'))in (('diag-advice-06','advice-v1'),('diag-field-07','field-v1'),('diag-route-08','route-v1'),('diag-authority-09','authority-v1'),('diag-evidence-10','evidence-v1'),('diag-independent-11','independent-v1'),('diag-context-12','context-v1'),('diag-memory-13','memory-v1'),('diag-typed-14b','typed-v1'),('diag-scope-15','scope-v1'),('diag-calendar-16','calendar-v1'),('diag-atlas-17','atlas-v1'),('diag-prism-18','prism-v1'),('diag-audit-19','audit-v1'),('diag-choice-20','choice-v1'),('diag-format-21','format-v1'),('diag-recipe-22','recipe-v1'),('diag-matrix-23','matrix-v1')) else ('PASS',)
    while True:
        if io.cancelled():return {'status':'CANCELLED_NO_NEW_DISPATCH','formalAcceptance':False}
        j=next((x for x in st['jobs'] if x['state']!='closed'),None)
        spent=sum(int(x['spent']) for x in st['jobs'] if x['state']=='closed')
        if j is None:
            ds=next((d for d in st['datasets'] if any(s['id'] not in st['closed'] for s in suites[d])),None)
            if ds is None:return {'status':'FINISHED','scenarios':dict(st['closed']),'spentAtoms':str(spent),'formalAcceptance':False}
            capacity=io.capacity(ds,[s['id'] for s in suites[ds] if s['id'] not in st['closed']]);picks=[];n=0
            for s in suites[ds]:
                if s['id'] in st['closed']:continue
                k=len(s['turns'])
                if n+k<=25 and (n+k)*maximum<=capacity and spent+(n+k)*maximum<=cap:picks.append(s);n+=k
            if not picks:return {'status':('ACCOUNT_CAPACITY_BLOCKED_NO_SEND' if capacity<cap-spent else 'OWNER_CAP_REACHED_NO_NEW_DISPATCH'),'spentAtoms':str(spent),'notRun':[s['id'] for d in st['datasets'] for s in suites[d] if s['id'] not in st['closed']],'formalAcceptance':False}
            j={'run':str(uuid.uuid4()),'ds':ds,'state':'planned','cases':[s['id'] for s in picks],'chats':[{'id':str(uuid.uuid4()),'ids':[str(uuid.uuid4()) for _ in s['turns']]} for s in picks],'turns':{},'remainingCapRub':str(D((cap-spent)//10000000)/100)}
            st['jobs'].append(j);io.save(st)
        picks=[next(s for s in suites[j['ds']] if s['id']==name) for name in j['cases']]
        if j['state']=='planned':
            io.prepare(j,picks);j['state']='frozen';io.save(st)
        if j['state']=='frozen':
            need(not io.cancelled(),'AGENT_PAUSED');io.publish(j);j['state']='approved';io.save(st)
        rec=io.report(j);need(int(rec['heldAtoms'])==int(rec['projectHeldAtoms'])==0 and int(rec['projectSpentAtoms'])==spent+int(rec['spentAtoms'])<=cap,'AGENT_ACCOUNTING_RECONCILIATION_REQUIRED')
        for s,chat in zip(picks,j['chats'],strict=True):
            failed=False
            for ix,t in enumerate(s['turns']):
                ident=chat['ids'][ix];entry=j['turns'].get(ident)
                if entry and entry.get('status') in (*usable,'FAIL','BLOCKED_DEPENDENCY'):
                    failed|=entry['status'] not in usable;continue
                if failed:j['turns'][ident]={'status':'BLOCKED_DEPENDENCY'};io.save(st);continue
                if io.cancelled():return {'status':'CANCELLED_NO_NEW_DISPATCH','formalAcceptance':False}
                obs=next(r for r in rec['results'] if r['id']==ident)
                if obs['state']=='unseen':
                    need(not entry,'AGENT_SENT_WITHOUT_RECEIPT_NO_RESEND')
                    # Fsync a marker BEFORE any network. An exception/crash can
                    # only lead to reconciliation, never resubmission.
                    j['turns'][ident]={'status':'send_requested'};io.save(st);io.send(j,chat,ident,t)
                    rec=io.report(j);obs=next(r for r in rec['results'] if r['id']==ident)
                need(obs['state']=='reconciled' and int(rec['heldAtoms'])==0 and spent+int(rec['spentAtoms'])<=cap,'AGENT_ACCOUNTING_RECONCILIATION_REQUIRED')
                result={**(io.grade_response(s['id'],ix+1,t,obs) if st.get('trial') in ('diag-advice-04','diag-advice-05','diag-advice-06') and st['package']=='advice-v1' or (st.get('trial'),st['package'])in (('diag-field-07','field-v1'),('diag-route-08','route-v1'),('diag-authority-09','authority-v1'),('diag-evidence-10','evidence-v1'),('diag-independent-11','independent-v1'),('diag-context-12','context-v1'),('diag-memory-13','memory-v1'),('diag-typed-14b','typed-v1'),('diag-scope-15','scope-v1'),('diag-calendar-16','calendar-v1'),('diag-atlas-17','atlas-v1'),('diag-prism-18','prism-v1'),('diag-audit-19','audit-v1'),('diag-choice-20','choice-v1'),('diag-format-21','format-v1'),('diag-recipe-22','recipe-v1'),('diag-matrix-23','matrix-v1')) else grade(t,obs)),'case':s['id'],'turn':ix+1,'observed':obs};j['turns'][ident]=result;io.save(st);io.emit(result);failed=result['status'] not in usable
        rec=io.report(j);need(int(rec['projectSpentAtoms'])==spent+int(rec['spentAtoms']) and int(rec['projectHeldAtoms'])==int(rec['heldAtoms'])==0 and all(r['state'] in ('reconciled','unseen') for r in rec['results']) and spent+int(rec['spentAtoms'])<=cap,'AGENT_ACCOUNTING_RECONCILIATION_REQUIRED')
        # Retire authorization and absent/skipped requests before the unused
        # headroom can be made available to another group.
        io.retire(j);j['state']='closed';j['spent']=rec['spentAtoms'];j['calls']=rec['modelCalls']
        for s,chat in zip(picks,j['chats'],strict=True):
            grades=[j['turns'][r]['status'] for r in chat['ids']];st['closed'][s['id']]='PASS' if all(g=='PASS' for g in grades) else 'REVIEW' if 'REVIEW' in usable and all(g in usable for g in grades) else 'FAIL'
        io.save(st)

FLASH_PRICE={'version':'cloud-internal-261229-flash1214','currency':'RUB','inputRubPerMillion':'24.4122','outputRubPerMillion':'122'}

def validate_root_plan(p,j,st,tariff,bound,picks,fixture,owner,now,*,targeted=False):
    """Authoritative independent validation BEFORE root publishes any bytes.
    A sidecar's JSON is not itself an authorization or path component."""
    import hashlib
    need(isinstance(tariff,dict) and set(tariff)=={'inputRubPerMillion','outputRubPerMillion','version','currency'} and tariff['currency']=='RUB' and re.fullmatch(r'[A-Za-z0-9._-]{1,64}',tariff['version']),'AGENT_TARIFF_CHANGED')
    rates=[]
    for k in ('inputRubPerMillion','outputRubPerMillion'):
        v=tariff[k];need(type(v)is str and re.fullmatch(r'(?:0|[1-9]\d{0,6})(?:\.\d{1,9})?',v) and 0<D(v)<=10000,'AGENT_TARIFF_CHANGED')
        rates.append(int(D(v)*ATOM))
    need(bound=={'modelVersion':'deepseek-ai/DeepSeek-V4.1-Flash-1214','inputTokens':131072,'outputTokens':8192} and tariff==FLASH_PRICE,'AGENT_PROVIDER_QUOTE_CHANGED')
    unit=(rates[0]*bound['inputTokens']+rates[1]*bound['outputTokens']+999999)//1000000
    req=[];need(len(j['chats'])==len(picks) and [s['id'] for s in picks]==j['cases'],'AGENT_FROZEN_SUITE_CHANGED')
    for s,ch in zip(picks,j['chats'],strict=True):
        need(len(ch['ids'])==len(s['turns']) and all(str(uuid.UUID(i))==i for i in [ch['id'],ch['epoch'],*ch['ids']]),'AGENT_FROZEN_CHAT_CHANGED')
        req.extend({'publicResearch':bool(st.get('webDigest')) and t['expect']=='source_or_explicit_limitation','id':ident,'chatId':ch['id'],'chatEpoch':ch['epoch'],'questionSha256':hashlib.sha256(t['text'].encode()).hexdigest()} for ident,t in zip(ch['ids'],s['turns'],strict=True))
    quote=unit*len(req)*st['slots'];need(0<quote<=atoms(j['remainingCapRub'])<=atoms(st['capRub']) and len(set(q['id'] for q in req))==len(req)<=25,'AGENT_FROZEN_QUOTE_CHANGED')
    uid,gen,rev,gr,seal,parent,cohort=fixture;need(uid==owner and str(uuid.UUID(gen))==gen and str(uuid.UUID(st['campaignId']))==st['campaignId'] and str(uuid.UUID(j['run']))==j['run'] and j['run']!=st['campaignId'],'AGENT_FROZEN_DATASET_CHANGED')
    a=dt.datetime.fromisoformat(p['startsAt']);b=dt.datetime.fromisoformat(p['expiresAt'])
    need(dt.datetime.fromisoformat(st['campaignStartsAt'])<=a<=now<b<=dt.datetime.fromisoformat(st['campaignExpiresAt']) and b-a<=dt.timedelta(minutes=110,seconds=1),'AGENT_DRAFT_EXPIRED_NO_SEND')
    if targeted and st.get('trial')=='diag-matrix-23':
        need(st['package']=='matrix-v1' and st['slots']==3 and st['capRub']=='50.00' and not st.get('webDigest') and len(req)==2 and len(picks)==1 and j['ds'] in ('standard_ledger','credit_ledger','goal_history') and st['questionCorpusSha256']=='d5e1c11a867b833e34d0bf84cd63b346f41537e1d0f45d33b472148998a7d992','AGENT_MATRIX_DENIED')
    elif targeted and st.get('trial')=='diag-recipe-22':
        need(st['package']=='recipe-v1' and st['slots']==3 and st['capRub']=='32.00' and not st.get('webDigest') and 0<len(req)<=2 and j['ds']=='goal_history' and st['questionCorpusSha256']=='bc3e062ed14d25a2807ca921c1baffdb268bf3363d22a73037f57ee996249623','AGENT_RECIPE_DENIED')
    elif targeted and st.get('trial')=='diag-format-21':
        need(st['package']=='format-v1' and st['slots']==3 and st['capRub']=='32.00' and not st.get('webDigest') and 0<len(req)<=2 and j['ds'] in ('goal_history','credit_ledger') and st['questionCorpusSha256']=='e3dcdeee3df9bcb90dafc19b571b6f64d3ee745c3ff7427b9a41e06cd5ba447f','AGENT_FORMAT_DENIED')
    elif targeted and st.get('trial')=='diag-choice-20':
        need(st['package']=='choice-v1' and st['slots']==3 and st['capRub']=='26.50' and not st.get('webDigest') and 0<len(req)<=2 and j['ds'] in ('goal_history','credit_ledger') and st['questionCorpusSha256']=='826b0c8810e451ecc31d672ef09a9a278c5209584fc9e8981265d3af67722034','AGENT_CHOICE_DENIED')
    elif targeted and st.get('trial')=='diag-audit-19':
        need(st['package']=='audit-v1' and st['slots']==3 and st['capRub']=='40.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds'] in ('goal_history','credit_ledger') and st['questionCorpusSha256']=='72f451894c27c16543398829e5d847721eb3b153ffbf80f133253e2fff6f156a','AGENT_SYSTEM_AUDIT_DENIED')
    elif targeted and st.get('trial')=='diag-prism-18':
        need(st['package']=='prism-v1' and st['slots']==3 and st['capRub']=='45.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds'] in ('goal_history','credit_ledger') and st['questionCorpusSha256']=='b24c1c4900ff1a8a6bd3db09f0f446d51004e0a3e6f1aa714c35228b352f7ec1','AGENT_PRISM_LANE_DENIED')
    elif targeted and st.get('trial')=='diag-atlas-17':
        need(st['package']=='atlas-v1' and st['slots']==3 and st['capRub']=='45.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds']=='credit_ledger' and st['questionCorpusSha256']=='c60e92d5c833cb2827ceb71ee2711283321bc8c5541fa322d45de92b719305ab','AGENT_ATLAS_LANE_DENIED')
    elif targeted and st.get('trial')=='diag-calendar-16':
        need(st['package']=='calendar-v1' and st['slots']==3 and st['capRub']=='45.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds']=='credit_ledger' and st['questionCorpusSha256']=='ad020c64011165af55fb18ac0c51f7867165d620edff6c0be275804e346e7a46','AGENT_CALENDAR_LANE_DENIED')
    elif targeted and st.get('trial')=='diag-scope-15':
        need(st['package']=='scope-v1' and st['slots']==3 and st['capRub']=='60.00' and not st.get('webDigest') and 0<len(req)<=4 and j['ds']=='credit_ledger' and st['questionCorpusSha256']=='7d8f932d6d92b5e423cfb20c7bd41aa8df497003c5360822a42b742793948e04','AGENT_SCOPE_LANE_DENIED')
    elif targeted and st.get('trial')=='diag-typed-14b':
        need(st['package']=='typed-v1' and st['slots']==3 and st['capRub']=='90.00' and not st.get('webDigest') and 0<len(req)<=7 and j['ds'] in ('standard_ledger','credit_ledger') and st['questionCorpusSha256']=='073960917f49b54aba1f7014821cca6de4f8d327d2c5b50cc57d4dbaf316b4ae','AGENT_TYPED_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-memory-13':
        need(st['package']=='memory-v1' and st['slots']==3 and st['capRub']=='90.00' and not st.get('webDigest') and 0<len(req)<=7 and j['ds'] in ('standard_ledger','credit_ledger') and st['questionCorpusSha256']=='18fc253d8be14774b9c16af4cdd8b661a1147b67751097d285f4a60a6509accc','AGENT_MEMORY_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-context-12':
        need(st['package']=='context-v1' and st['slots']==3 and st['capRub']=='45.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds'] in ('standard_ledger','credit_ledger') and st['questionCorpusSha256']=='bf828cdb60d0a83224479d6470566216e43b4f4a851a3d47466ec0f8d5b5fad3','AGENT_CONTEXT_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-independent-11':
        need(st['package']=='independent-v1' and st['slots']==3 and st['capRub']=='60.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds'] in ('standard_ledger','credit_ledger') and st['questionCorpusSha256']=='529b1cb2ce0b2c7fae080f6b9ec6148cb4eb5fadabfe7cc86cfc89085a968e1c','AGENT_INDEPENDENT_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-evidence-10':
        need(st['package']=='evidence-v1' and st['slots']==3 and st['capRub']=='42.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds'] in ('goal_history','standard_ledger','credit_ledger') and st['questionCorpusSha256']=='9d61b2d6293ebbc7e678a99ce3321f3028d6515d03b07412d21e061d969b161f','AGENT_EVIDENCE_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-authority-09':
        need(st['package']=='authority-v1' and st['slots']==3 and st['capRub']=='60.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds'] in ('goal_history','standard_ledger','credit_ledger') and st['questionCorpusSha256']=='505214ffeda86e7719239620586e9b9b845e2d1ae8af64de54dafae202e75e01','AGENT_AUTHORITY_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-route-08':
        need(st['package']=='route-v1' and st['slots']==3 and st['capRub']=='60.00' and not st.get('webDigest') and 0<len(req)<=3 and j['ds'] in ('goal_history','standard_ledger','credit_ledger') and st['questionCorpusSha256']=='471d9340a18db352fe0f855dc865bf8ae62c4a1420ceb53607381ff8bdcadb86','AGENT_ROUTE_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-field-07':
        need(st['package']=='field-v1' and st['slots']==2 and st['capRub']=='18.35' and not st.get('webDigest') and 0<len(req)<=2 and j['ds'] in ('goal_history','standard_ledger','credit_ledger') and st['questionCorpusSha256']=='9ad9a2e0e29e0c11dba647db499803bf269cbf73ced590239f30330747faf3a5','AGENT_FIELD_SCOPE_DENIED')
    elif targeted and st.get('trial')=='diag-advice-06':
        allowed={'risk-horizon','six-million-no-history','year-vs-quarter','deposit-capitalization','deadline-gap','loan-principal-interest'}
        need(st['package']=='advice-v1' and st['slots']==2 and st['capRub']=='23.30' and not st.get('webDigest') and 0<len(req)<=4 and all(c['id'] in allowed for c in picks),'AGENT_FOCUSED_SCOPE_DENIED')
    elif targeted:need(st['package'] in ('smoke-v1','advice-v1') and (st['package']=='smoke-v1' or st['trial'] in ('diag-advice-01','diag-advice-02','diag-advice-03','diag-advice-04','diag-advice-05') and atoms(st['capRub'])<=(33050000000 if st['trial']=='diag-advice-05' else 44860000000 if st['trial']=='diag-advice-04' else 54140000000 if st['trial']=='diag-advice-03' else 64600000000 if st['trial']=='diag-advice-02' else 74060000000)) and not st.get('webDigest') and 0<st['slots']<=3 and len(req)<=4 and atoms(st['capRub'])<=100*ATOM,'AGENT_TARGETED_SCOPE_DENIED')
    evidenceKey='targetedSha256' if targeted else 'offlineSha256'
    exact={'version':'cashneuro-agent-targeted-diagnostic/1' if targeted else 'cashneuro-native-agent-permit/1','runId':j['run'],'campaignId':st['campaignId'],'campaignStartsAt':st['campaignStartsAt'],'campaignExpiresAt':st['campaignExpiresAt'],'campaignCapRub':st['capRub'],'userId':owner,'dataset':j['ds'],'releaseSha':st['sha'],'sourceSha256':st['source'],'manifestSha256':st['manifest'],evidenceKey:st['evidence'],'parentScope':parent,'budgetCohort':cohort,'webPolicySha256':st.get('webDigest') if any(r['publicResearch'] for r in req) else None,'generation':gen,'dataRevision':rev,'globalRevision':gr,'sealSha256':seal,
       'policy':{'version':'cashneuro-agent/1','maxModelCalls':st['slots'],'maxToolActions':12,'maxConcurrentTools':2,'maxExternalRequests':2 if any(r['publicResearch'] for r in req) else 0,'turnDeadlineMs':110000,'maxContextBytes':98304,'maxReceiptBytes':2097152},
       'bound':bound,'price':tariff,'quoteAtoms':str(quote),'capRub':j['remainingCapRub'],'startsAt':p['startsAt'],'expiresAt':p['expiresAt'],'requests':req}
    need(json.dumps(exact,sort_keys=True)==json.dumps(p,sort_keys=True),'AGENT_FROZEN_GRANT_CHANGED');return quote
