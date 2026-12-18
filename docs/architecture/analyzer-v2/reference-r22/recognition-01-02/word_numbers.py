"""Bounded Russian cardinal-number candidate grammar. Not a financial dictionary or intent parser."""
import regex as re
from decimal import Decimal, localcontext
from audit_extraction import utf16_offsets, quote_ranges
from literal_guard import scan

# Explicit token grammar, independent of financial product/role. Forms not listed fall back.
TABLE={
0:'ноль нуль нуля нулю нулем',1:'один одна одно одного одной одному одним одну',2:'два две двух двум двумя',3:'три трех трем тремя',4:'четыре четырех четырем четырьмя',5:'пять пяти пятью',6:'шесть шести шестью',7:'семь семи семью',8:'восемь восьми восемью восьмью',9:'девять девяти девятью',10:'десять десяти десятью',11:'одиннадцать одиннадцати',12:'двенадцать двенадцати',13:'тринадцать тринадцати',14:'четырнадцать четырнадцати',15:'пятнадцать пятнадцати',16:'шестнадцать шестнадцати',17:'семнадцать семнадцати',18:'восемнадцать восемнадцати',19:'девятнадцать девятнадцати',20:'двадцать двадцати',30:'тридцать тридцати',40:'сорок сорока',50:'пятьдесят пятидесяти',60:'шестьдесят шестидесяти',70:'семьдесят семидесяти',80:'восемьдесят восьмидесяти',90:'девяносто девяноста',100:'сто ста',200:'двести двухсот',300:'триста трехсот',400:'четыреста четырехсот',500:'пятьсот пятисот',600:'шестьсот шестисот',700:'семьсот семисот',800:'восемьсот восьмисот',900:'девятьсот девятисот'}
CARD={w:n for n,s in TABLE.items() for w in s.split()}
HALF={'полтора':Decimal('1.5'),'полторы':Decimal('1.5'),'полутора':Decimal('1.5'),'полтысячи':Decimal(500),'полмиллиона':Decimal(500000),'полмиллиарда':Decimal(500000000)}
DENOM={w:10**n for n,forms in [(1,'десятая десятых десятую'),(2,'сотая сотых сотую'),(3,'тысячная тысячных тысячную')] for w in forms.split()}
TOK=re.compile(r'[А-Яа-яЁё]+|[0-9]+(?:[,.][0-9]+)?')
H=re.compile(r'[ \u00a0\u202f]+\Z')
NUM=re.compile(r'[0-9]+(?:[,.][0-9]+)?\Z')

def scales(dictionary):
    out={};excluded={'к','тыс','млн','млрд'}
    for e in dictionary['entries']:
        t=e['target'];v={'scale_thousand':1000,'scale_million':10**6,'scale_billion':10**9}.get(t['key']) if t['kind']=='unit' else None
        if v:
            for f in e['forms']:
                f=f.lower().replace('ё','е')
                if re.fullmatch('[а-я]+',f) and f not in excluded:out[f]=v
    return out

def group(ws):
    if not ws:return None
    if len(ws)==1:
        if ws[0] in HALF:return HALF[ws[0]]
        if NUM.fullmatch(ws[0]) and sum(c.isdigit() for c in ws[0])<=64:return Decimal(ws[0].replace(',','.'))
    if len(ws)>=3 and ws[-2:]==['с','половиной']:
        b=group(ws[:-2]);return b+Decimal('0.5') if b is not None and b==int(b) else None
    if len(ws)>=3 and ws[-2:]==['с','четвертью']:
        b=group(ws[:-2]);return b+Decimal('0.25') if b is not None and b==int(b) else None
    for i,w in enumerate(ws):
        if w in ('целая','целых','целую'):
            a=group(ws[:i]);b=group(ws[i+1:-1]);den=DENOM.get(ws[-1]);
            if a is not None and b is not None and den and a==int(a) and b==int(b) and 0<=b<den:return a+b/Decimal(den)
            return None
    if ws[-1] in DENOM:
        n=group(ws[:-1]);den=DENOM[ws[-1]]
        return n/Decimal(den) if n is not None and n==int(n) and 0<=n<den else None
    if any(w not in CARD for w in ws):return None
    ns=[CARD[w] for w in ws];i=0;total=0
    if len(ns)==1:return Decimal(ns[0])
    if ns[0]>=100:total=ns[0];i=1
    if i<len(ns):
        n=ns[i]
        if n>=100 or n==0 and i>0:return None
        total+=n;i+=1
        if n>=20 and i<len(ns) and 1<=ns[i]<=9:total+=ns[i];i+=1
    return Decimal(total) if i==len(ns) else None

def parse(ws,scale):
    sign=1;word_sign=bool(ws and ws[0] in ('минус','плюс'))
    if word_sign:
        sign=-1 if ws[0]=='минус' else 1;ws=ws[1:]
    if not ws:return None
    if ws[0].startswith(('-', '+')) and NUM.fullmatch(ws[0][1:]):
        if word_sign:return None
        sign=-1 if ws[0][0]=='-' else 1;ws=[ws[0][1:]]+ws[1:]
    # Bare полмиллиона is an atomic value, never multiply it by another scale.
    if len(ws)>1 and any(w in ('полтысячи','полмиллиона','полмиллиарда') for w in ws):return None
    if len(ws)==2 and NUM.fullmatch(ws[0]) and ws[1] in scale:
        g=group(ws[:1]);return sign*g*scale[ws[1]] if g is not None else None
    total=Decimal(0);prev=10**12;start=0
    for i,w in enumerate(ws):
        if w not in scale:continue
        m=scale[w];g=group(ws[start:i]) if start<i else Decimal(1)
        if g is None or not 0<g<1000 or m>=prev or (g!=int(g) and i!=len(ws)-1):return None
        total+=g*m;prev=m;start=i+1
    if start<len(ws):
        g=group(ws[start:]);
        if g is None or (start and not 0<=g<prev):return None
        total+=g
    return total*sign

def scan_words(text,dictionary):
    scale=scales(dictionary);members=set(CARD)|set(HALF)|set(DENOM)|set(scale)|{'целая','целых','целую','минус','плюс'}
    offs=utf16_offsets(text);cp={v:i for i,v in enumerate(offs)};qr,_=quote_ranges(text);out=[]
    # Reuse whole numeric envelopes. Never tokenize a malformed/ambiguous numeric fragment into smaller numbers.
    rawnums=[x for x in scan(text) if x['kind']!='operator']
    chosen=[]
    for x in sorted(rawnums,key=lambda x:(x['span'][0],-x['span'][1],x['kind']=='decimal')):
        a,b=map(cp.get,x['span']); overlap=[t for t in chosen if a<t['end'] and b>t['start']]
        if overlap:
            if any(t['start']<=a and b<=t['end'] for t in overlap):continue
            a=min([a]+[t['start'] for t in overlap]);b=max([b]+[t['end'] for t in overlap]);chosen=[t for t in chosen if t not in overlap]
            chosen.append({'start':a,'end':b,'word':'#blocked','number':True,'ambiguous':True});continue
        valid=x['kind']=='decimal' and 'adjacent_word' not in x.get('flags',[])
        chosen.append({'start':a,'end':b,'word':x['value'] if valid else '#blocked','number':True,'ambiguous':bool(x.get('alternatives')) or not valid})
    ts=chosen[:]
    for m in re.finditer(r'[А-Яа-яЁё]+',text):
        if any(m.start()<t['end'] and m.end()>t['start'] for t in chosen):continue
        if m.start() and re.fullmatch(r'[\p{L}\p{N}\p{M}_]',text[m.start()-1]):continue
        if m.end()<len(text) and re.fullmatch(r'[\p{L}\p{N}\p{M}_]',text[m.end()]):continue
        ts.append({'start':m.start(),'end':m.end(),'word':m.group().lower().replace('ё','е'),'number':False,'ambiguous':False})
    ts.sort(key=lambda t:(t['start'],t['end']));i=0
    def w(j):return ts[j]['word']
    def adjacent(j):return j>0 and bool(H.fullmatch(text[ts[j-1]['end']:ts[j]['start']]))
    def numeric(j):return ts[j]['number'] or w(j) in members
    while i<len(ts):
        if not numeric(i):i+=1;continue
        a=i;j=i+1
        while j<len(ts) and adjacent(j):
            if numeric(j):j+=1;continue
            if w(j)=='с' and j+1<len(ts) and adjacent(j+1) and w(j+1) in ('половиной','четвертью'):
                j+=2;continue
            break
        ws=[w(k) for k in range(a,j)];i=j
        if all(t['number'] for t in ts[a:j]):continue
        with localcontext() as ctx:
            ctx.prec=96
            val=None if '#blocked' in ws or len(ws)>32 else parse(ws,scale)
        aa,bb=ts[a]['start'],ts[j-1]['end']
        item={'span':[offs[aa],offs[bb]],'raw':text[aa:bb], 'kind':'word_number' if val is not None else 'unresolved_word_number','consumedScale':any(x in scale or x in ('полтысячи','полмиллиона','полмиллиарда') for x in ws),'value':format(val,'f') if val is not None else None,'formatAmbiguous':any(t['ambiguous'] for t in ts[a:j]),'quoted':any(aa<y and bb>x for x,y in qr)}
        out.append(item)
    return out
