"""Deterministic literal envelope scanner, design reference. No intent binding.
Every numeric-looking fragment is retained or explicitly blocked from scalar use.
"""
import regex as re
import datetime as dt
from decimal import Decimal
from audit_extraction import utf16_offsets, quote_ranges

H = r'[ \u00a0\u202f]'
D = r'[0-9]'
# Consume maximal contiguous numeric syntax; spaces between digits may be grouping or separate values.
# Leading sign only if not immediately following a numeric operand; see sign handling below.
ENV = re.compile(r"[0-9]+(?:(?:[.,/:_\-'’−–—]|[ \u00a0\u202f]+|[\p{Cf}]+|[eE][+\-−]?)[0-9]+)*")
GROUP = re.compile(r'[0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+(?:[.,][0-9]+)?\Z')
PLAIN = re.compile(r'[0-9]+(?:[.,][0-9]+)?\Z')
ISO = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}\Z')
DMY = re.compile(r'[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{4}\Z')
SLASH = re.compile(r'[0-9]+(?:/[0-9]+)+\Z')
CLOCK = re.compile(r'[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?\Z')
RANGE = re.compile(r'([0-9]+(?:[.,][0-9]+)?)([-−–—])([0-9]+(?:[.,][0-9]+)?)\Z')
SHORT_DATE = re.compile(r'[0-9]{1,2}\.[0-9]{1,2}\Z')
SIGN = re.compile(r'[+\-−][ \u00a0\u202f]*\Z')
MAX_DIGITS=64

def scan(s):
    offs=utf16_offsets(s); qr,_=quote_ranges(s); out=[]; occupied=[]
    def add(a,b,kind,**kw):
        out.append(dict(span=[offs[a],offs[b]],raw=s[a:b],kind=kind,quoted=any(a<y and b>x for x,y in qr),**kw))
    def decimal(a,b,text,**kw):
        clean=re.sub(H,'',text).replace('−','-').replace(',','.')
        if sum(c.isdigit() for c in clean)>MAX_DIGITS:
            add(a,b,'unresolved',reason='digit_limit',**kw);return
        val=Decimal(clean)
        # Do not silently round. Canonical decimal no exponent, preserve decimal value.
        add(a,b,'decimal',value=format(val,'f'),**kw)
    for m in ENV.finditer(s):
        a,b=m.span();v=m.group();start=a;sign='';sign_alt=False
        sm=SIGN.search(s[:a])
        if sm:
            before=s[:sm.start()].rstrip()
            if not before or before[-1] not in '0123456789)]':
                start=sm.start();sign=sm.group()[0];sign_alt=True
            else:
                add(sm.start(),sm.start()+1,'operator',value=sm.group()[0]);
        occupied.append((start,b))
        pre=s[:start].rstrip(' \u00a0\u202f')
        if (sign and pre and pre[-1] in '+-−±') or (a and s[a-1]=='±'):
            aa=len(pre)-1 if sign else a-1
            add(aa,b,'unresolved',reason='compound_sign');continue
        # Unicode digits immediately adjacent to ASCII must not be interpreted as a complete scalar.
        if (a and s[a-1].isnumeric() and not s[a-1].isascii()) or (b<len(s) and s[b].isnumeric() and not s[b].isascii()):
            add(start,b,'unresolved',reason='mixed_numeric_script');continue
        if sum(c.isdigit() for c in v)>MAX_DIGITS:
            add(start,b,'unresolved',reason='digit_limit');continue
        if ISO.fullmatch(v) or DMY.fullmatch(v):
            try:
                d=dt.date.fromisoformat(v) if '-' in v else dt.datetime.strptime(v,'%d.%m.%Y').date()
                add(a,b,'date',value=d.isoformat(),alternatives=['expression'] if '-' in v else [])
            except ValueError:add(a,b,'unresolved',reason='invalid_date',alternatives=['expression'] if '-' in v else [])
            if sign:add(start,b,'unresolved',reason='sign_on_date_shape')
            continue
        if SLASH.fullmatch(v):
            add(start,b,'unresolved',reason='slash_compound',alternatives=['date','fraction','division'] if v.count('/')==1 else ['date','division']);continue
        if CLOCK.fullmatch(v):
            add(start,b,'unresolved',reason='clock_shape',alternatives=['time','ratio']);continue
        r=RANGE.fullmatch(v)
        if r:
            add(start,b,'compound',reason='range_or_expression',alternatives=['range','expression'],parts=[r[1],r[2],r[3]]);continue
        if PLAIN.fullmatch(v) or GROUP.fullmatch(v):
            # A short dot date may also be a decimal; preserve both in one occurrence.
            alternatives=['date_without_year'] if SHORT_DATE.fullmatch(v) else []
            if sign_alt:alternatives.append('unary_or_operator')
            flags=[]
            if a and (s[a-1].isalnum() or s[a-1]=='_'):flags.append('adjacent_word')
            if b<len(s) and (s[b].isalpha() or s[b]=='_'):flags.append('adjacent_word_or_unit')
            decimal(start,b,sign+v,alternatives=alternatives,flags=flags);continue
        # All other envelopes retained atomically; no naked component amounts.
        add(start,b,'unresolved',reason='compound_numeric_not_resolved',alternatives=['separate_values','other_numeric_format']);
    for m in re.finditer(r'\p{N}+',s):
        if any(c not in '0123456789' for c in m.group()):
            add(*m.span(),'unresolved',reason='non_ascii_numeric')
    return sorted(out,key=lambda x:(x['span'],x['kind']))

# A conservative scalar view used only by the audit, never the full binder.
def scalars(s):
    return [x for x in scan(s) if x['kind']=='decimal' and not x['quoted'] and not x['flags'] and not x['alternatives']]
