#!/usr/bin/env python3
"""Read-only design prototype; not a production NLP parser or a wire contract."""
import argparse, collections, datetime, hashlib, json, pathlib, unicodedata as U
from decimal import Decimal
import regex as re

def fold_map(s):
    # NFKC on grapheme clusters, then lower/casefold, ё→е; whitespace collapsed.
    # Whole-string equivalence is checked separately against the actual dictionary.
    chars=[]; spans=[]
    for m in re.finditer(r'\X',s):
        for c in U.normalize('NFKC',m.group()).casefold().replace('ё','е'):
            if c.isspace():
                if chars and chars[-1]==' ': spans[-1]=(spans[-1][0],m.end())
                elif chars: chars.append(' ');spans.append(m.span())
            else: chars.append(c);spans.append(m.span())
    if chars and chars[-1]==' ': chars.pop();spans.pop()
    return ''.join(chars),spans

def fold(s):return fold_map(s)[0]
def ref(e):return (e['target']['kind'],e['target']['key'])
def word(c):return bool(c and (c.isalnum() or U.category(c).startswith('M') or c=='_'))
def utf16_offsets(s):
    out=[0]
    for c in s:out.append(out[-1]+(2 if ord(c)>65535 else 1))
    return out

def quote_ranges(s):
    pairs={'«':'»','“':'”','„':'“','"':'"'}; stack=[]; ranges=[]; issues=[]
    for i,c in enumerate(s):
        if stack and c==stack[-1][1]:
            a,_=stack.pop();ranges.append((a,i+1))
        elif c in pairs: stack.append((i,pairs[c]))
        elif c in ('»','”'): issues.append(('unpaired_quote',i,i+1))
    for a,_ in stack: issues.append(('unpaired_quote',a,len(s)));ranges.append((a,len(s)))
    return sorted(ranges),issues

class Index:
    def __init__(self,entries):
        self.forms=collections.defaultdict(set);self.trie={}
        for e in entries:
            for f in e['forms']:self.forms[fold(f)].add(ref(e))
        for f,targets in self.forms.items():
            n=self.trie
            for c in f:n=n.setdefault(c,{})
            n[None]=targets
    def matches(self,s,entities=(),scope=None):
        norm,mapping=fold_map(s); offsets=utf16_offsets(s); qr,issues=quote_ranges(s)
        candidates=[]
        def add(kind,key,a,b,match='exact',entity=None):
            item={'kind':kind,'key':key,'span':[offsets[a],offsets[b]],'raw':s[a:b],'match':match,
                  'quote_overlap':any(a<y and b>x for x,y in qr)}
            if entity is not None:item['entity']=entity
            if kind=='unit' and fold(s[a:b]) in {'к','г.','р.','раз'}:item['needs_context']=True
            candidates.append(item)
        def accept(i,j,kind):
            # Never begin/end in the interior of a folded grapheme (e.g. ﬀ → ff).
            if i and mapping[i]==mapping[i-1] or j<len(norm) and mapping[j-1]==mapping[j]:return False
            left=norm[i-1] if i else ''; right=norm[j] if j<len(norm) else ''
            # Unit suffix can be immediately preceded by digits (200к, 12руб).
            if word(norm[i]) and word(left) and not(kind=='unit' and left.isdigit() and norm[i].isalpha()):return False
            if word(norm[j-1]) and word(right):return False
            return True
        for i in range(len(norm)):
            n=self.trie;j=i
            while j<len(norm) and norm[j] in n:
                n=n[norm[j]];j+=1
                for kind,key in sorted(n.get(None,())):
                    if accept(i,j,kind):add(kind,key,mapping[i][0],mapping[j-1][1])
        # Synthetic already-authorized entity snapshot. Never query external/foreign data.
        for e in entities:
            if e['scope']!=scope or not e['allowed']:continue
            for label in e['aliases']:
                f=fold(label);i=norm.find(f)
                while f and i>=0:
                    j=i+len(f)
                    if accept(i,j,'entity'):add('entity',e['role'],mapping[i][0],mapping[j-1][1],entity=e['id'])
                    i=norm.find(f,i+1)
        # Dedupe same candidate, not competing roles/IDs/occurrences.
        candidates=list({json.dumps(x,sort_keys=True,ensure_ascii=False):x for x in candidates}.values())
        return sorted(candidates,key=lambda x:(x['span'],x['kind'],x['key'],x.get('entity',''))),issues

# Literal scanning uses ORIGINAL text, not lexical NFKC. Deliberately limited grammar.
NUMBER=re.compile(r'[+\-−]?(?:[0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+|[0-9]+)(?:[,.][0-9]+)?')
DATE=re.compile(r'(?<![0-9])(?:[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{4})(?![0-9])')

def literals(s):
    offsets=utf16_offsets(s);qr,_=quote_ranges(s);out=[]
    def add(kind,a,b,**kw):out.append({'kind':kind,'span':[offsets[a],offsets[b]],'raw':s[a:b], 'quote_overlap':any(a<y and b>x for x,y in qr),**kw})
    dates=[]
    for m in DATE.finditer(s):
        try:
            d=datetime.date.fromisoformat(m.group()) if '-' in m.group() else datetime.datetime.strptime(m.group(),'%d.%m.%Y').date()
            add('calendar_date',*m.span(),value=d.isoformat());dates.append(m.span())
        except ValueError:add('unresolved_literal',*m.span(),reason='invalid_calendar_date');dates.append(m.span())
    for m in NUMBER.finditer(s):
        a,b=m.span();v=m.group()
        # Preserve date-vs-arithmetic alternatives; never treat date components as independent amounts.
        date_overlap=any(a<y and b>x for x,y in dates)
        # 10-20 is not 10 and negative 20. Retain hyphen as structural evidence.
        if v[0] in '+-−' and a and (s[a-1].isdigit() or s[a-1] in '.,'):
            add('separator_or_operator',a,a+1);a+=1;v=v[1:]
        clean=v.replace('−','-').replace(' ','').replace('\u00a0','').replace('\u202f','').replace(',','.')
        flags=['date_shape_overlap'] if date_overlap else []
        if a and word(s[a-1]):flags.append('adjacent_word')
        if b<len(s) and word(s[b]):flags.append('adjacent_word_or_unit')
        if a>=2 and s[a-1] in '.,' and s[a-2].isdigit() or b+1<len(s) and s[b] in '.,' and s[b+1].isdigit():flags.append('multi_separator')
        # Preserve numeric magnitude as exact decimal string. Never infer unit, role or period here.
        add('decimal',a,b,value=str(Decimal(clean)),flags=flags)
    for m in re.finditer(r'[0-9]+(?:[.,][0-9]+)?[eE][+\-]?[0-9]+|[0-9]+(?:[.,][0-9]+){2,}|[0-9]+[ \u00a0\u202f]+[0-9]{1,2}(?![0-9])|[^\x00-\x7f]',s):
        v=m.group()
        if len(v)==1 and (v.isnumeric() and v not in '0123456789'):
            add('unresolved_literal',*m.span(),reason='non_ascii_numeric')
        elif len(v)>1 and not any(m.start()<y and m.end()>x for x,y in dates):
            # Conservative flag: can also be two separate numbers, requires syntax.
            add('unresolved_literal',*m.span(),reason='compound_numeric_not_resolved')
    return sorted(out,key=lambda x:(x['span'],x['kind']))

def main():
    p=argparse.ArgumentParser();p.add_argument('dictionary');p.add_argument('output');args=p.parse_args()
    raw=pathlib.Path(args.dictionary).read_bytes();d=json.loads(raw);index=Index(d['entries']);checks=[]
    def check(name,condition,detail=None):
        checks.append({'name':name,'passed':bool(condition),**({'detail':detail} if detail is not None else {})})
    def hits(s,kind,key,**kwargs):return [x for x in index.matches(s,**kwargs)[0] if x['kind']==kind and x['key']==key]
    def nums(s):return [(x['raw'],x['value']) for x in literals(s) if x['kind']=='decimal' and 'date_shape_overlap' not in x['flags']]
    check('dictionary_version',d['version'].endswith('/4'),d['version'])
    check('entry_count',len(d['entries'])==998)
    check('unique_forms',len(index.forms)==2775)
    check('form_links',sum(map(len,index.forms.values()))==2961)
    check('collisions',sum(len(v)>1 for v in index.forms.values())==161)
    expected=collections.defaultdict(set)
    for e in d['entries']:
        for f in e['forms']:
            expected[re.sub(r'\s+',' ',U.normalize('NFKC',f).casefold().replace('ё','е')).strip()].add(ref(e))
    check('normalization_matches_independent_whole_string_on_dictionary',dict(expected)==dict(index.forms))
    # Exhaustive scan every unique form, compare full-span exact target set, not just first hit.
    misses=[]
    for form,want in sorted(expected.items()):
        s='«'+form+'»';end=utf16_offsets(s)[-2];got={(x['kind'],x['key']) for x in index.matches(s)[0] if x['span']==[1,end]}
        if got!=want:misses.append({'form':form,'missing':sorted(want-got),'extra':sorted(got-want)})
    check('all_2775_forms_full_span_candidates',not misses,{'forms':len(expected),'links':sum(map(len,expected.values())),'failures':misses})
    # Every collision group retains all possible targets on same span.
    col=[f for f,v in expected.items() if len(v)>1]
    check('all_161_collision_groups_preserved',not any(x['form'] in col for x in misses),len(col))
    lex=[('ё case whitespace','  СТАВКА\u00a0  ГОДОВЫХ  ','role','rate',True),('credit','КРЕДИТ','subject','loan',True),('not substring','микрокредитование','subject','loan',False),('negative','не больше 5000','marker','lte',True),('negation kept','не больше 5000','marker','not',True),('not interior','нечто','marker','not',False),('grouping','по месяцам','enum','analysis.grouping.time',True),('granularity','по месяцам','enum','analysis.granularity.month',True),('scale joined','200к','unit','scale_thousand',True),('scale not interior','200кредит','unit','scale_thousand',False),('decimal unit','12,5%','unit','percent',True),('pp','2 п.п.','unit','percent_point',True),('year','12% годовых','unit','percent_per_year',True),('monthly','12 процентов в месяц','unit','percent_per_month',True),('view','без пересчёта','enum','context.mode.view',True),('refund','возврат покупки','subject','refund',True),('read','покажи','action','read',True),('compute alternative','покажи','action','compute',True),('quoted not','«Не брать»','marker','not',True),('currency','100₽','unit','RUB',True)]
    for name,s,k,key,yes in lex:check('lex:'+name,bool(hits(s,k,key))==yes)
    s='😀  СЧЁТ\u00a0«Не брать» и ставка 12%'; off=utf16_offsets(s); matches,_=index.matches(s)
    check('utf16_roundtrip_every_candidate',all(s.encode('utf-16-le')[2*x['span'][0]:2*x['span'][1]].decode('utf-16-le')==x['raw'] for x in matches))
    check('emoji_before_span',any(x['span'][0]==4 for x in matches))
    check('quoted_marker_not_command',all(x['quote_overlap'] for x in hits(s,'marker','not')) and bool(hits(s,'marker','not')))
    check('unclosed_quote_flag',bool(index.matches('«Сбер')[1]))
    check('unpaired_close_flag',bool(index.matches('Сбер»')[1]))
    check('grapheme_no_partial_normalization_match',fold('е\u0308')=='е')
    check('whitespace_span_roundtrip',any(x['raw']=='по\u00a0  месяцам' for x in hits('по\u00a0  месяцам','enum','analysis.grouping.time')))
    check('short_scale_requires_context',all(x.get('needs_context') for x in hits('к цели','unit','scale_thousand')) and bool(hits('к цели','unit','scale_thousand')))
    entities=[{'scope':'a','allowed':True,'role':'bank','id':'b1','aliases':['Т-Банк']},{'scope':'a','allowed':True,'role':'account','id':'a1','aliases':['Т-Банк','Т-Банк']},{'scope':'a','allowed':True,'role':'merchant','id':'m1','aliases':['Не брать']},{'scope':'b','allowed':True,'role':'account','id':'foreign','aliases':['Т-Банк']},{'scope':'a','allowed':False,'role':'account','id':'denied','aliases':['Т-Банк']}]
    s='Т-Банк и Т-Банк, кроме «Не брать»'; e=[x for x in index.matches(s,entities,scope='a')[0] if x['kind']=='entity']
    check('dynamic_competing_roles_same_span',len([x for x in e if x['entity'] in ('b1','a1')])==4)
    check('dynamic_foreign_and_denied_excluded',not any(x['entity'] in ('foreign','denied') for x in e))
    check('dynamic_repeated_occurrences_preserved',len({tuple(x['span']) for x in e if x['entity']=='a1'})==2)
    check('dynamic_alias_dedup',len([x for x in e if x['entity']=='a1'])==2)
    check('dynamic_quoted_name',any(x['entity']=='m1' and x['quote_overlap'] for x in e))
    check('dynamic_no_scope_no_entities',not any(x['kind']=='entity' for x in index.matches(s,entities)[0]))
    check('dynamic_name_not_substring',not any(x['kind']=='entity' for x in index.matches('СуперТ-Банк',entities,scope='a')[0]))
    numeric=[('space group','500 000 ₽',[('500 000','500000')]),('nbsp','500\u00a0000 рублей',[('500\u00a0000','500000')]),('narrow nbsp','1\u202f234\u202f567,89',[('1\u202f234\u202f567,89','1234567.89')]),('decimal comma','3,5 млн',[('3,5','3.5')]),('decimal dot','12.50%',[('12.50','12.50')]),('minus unicode','−20%',[('−20','-20')]),('plus','+2 п.п.',[('+2','2')]),('zero','0 рублей',[('0','0')]),('two equal occurrences','20 рублей и 20 дней',[('20','20'),('20','20')]),('range','10-20 тысяч',[('10','10'),('20','20')]),('en dash','10–20',[('10','10'),('20','20')]),('unit adjacent','200к',[('200','200')]),('not date numbers','01.10.2026 и 12%',[('12','12')]),('iso date','2026-10-01',[ ]),('invalid date','31.02.2026',[]),('separate numbers','12 34',[('12','12'),('34','34')]),('quoted numbers','«Счёт 123»',[('123','123')])]
    for name,s,want in numeric:check('literal:'+name,nums(s)==want,{'actual':nums(s),'expected':want})
    check('literal:date_arithmetic_alternatives_retained',any(x['kind']=='decimal' and 'date_shape_overlap' in x['flags'] for x in literals('2026-10-01')))
    check('literal:invalid_date_not_an_amount',all('date_shape_overlap' in x['flags'] for x in literals('31.02.2026') if x['kind']=='decimal'))
    check('lex:october_inflected',bool(hits('за октябре','enum','calendar.month.october')))
    check('lex:yesterday_relative',bool(hits('вчера','marker','yesterday')))
    check('lex:date_not_resolved_by_dictionary',all('value' not in x for x in index.matches('вчера')[0]))
    check('literal:calendar_date',any(x.get('value')=='2026-10-01' for x in literals('01.10.2026')))
    check('literal:leap_valid',any(x.get('value')=='2024-02-29' for x in literals('29.02.2024')))
    check('literal:leap_invalid',any(x.get('reason')=='invalid_calendar_date' for x in literals('29.02.2026')))
    check('literal:range_separator',any(x['kind']=='separator_or_operator' for x in literals('10-20')))
    check('literal:quoted',all(x['quote_overlap'] for x in literals('«123»')))
    check('literal:scientific_unresolved',any(x.get('reason')=='compound_numeric_not_resolved' for x in literals('1e6')))
    check('literal:multi_separator_unresolved',any(x.get('reason')=='compound_numeric_not_resolved' for x in literals('1.234,56')))
    check('literal:unicode_not_silently_folded',not nums('²') and any(x.get('reason')=='non_ascii_numeric' for x in literals('²')))
    check('literal:no_inferred_role_or_unit',all('unit' not in x and 'role' not in x for x in literals('12% годовых')))
    check('literal:embedded_word_marked',any('adjacent_word' in x.get('flags',[]) for x in literals('СБП123')))
    check('literal:identical_numbers_distinct_spans',len({tuple(x['span']) for x in literals('20 и 20') if x['kind']=='decimal'})==2)
    out={'status':'design_prototype_only','dictionary_sha256':hashlib.sha256(raw).hexdigest(),'checks_passed':sum(x['passed'] for x in checks),'checks_total':len(checks),'exhaustive_form_count':len(expected),'exhaustive_form_links':sum(map(len,expected.values())),'checks':checks,'limitations':['No full NLP, role binding, relative date resolution, fuzzy matching, dynamic DB, authorization service, real server implementation or provider calls.','Regex literal subset is deliberately incomplete; unresolved/adjacent candidates are not grounds for local execution.','Fixture entities are synthetic; authorization filtering here is only a design invariant demonstration.']}
    pathlib.Path(args.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print(out['checks_passed'], '/',out['checks_total']);print([x for x in checks if not x['passed']]);return 0 if all(x['passed'] for x in checks) else 1
if __name__=='__main__':raise SystemExit(main())
