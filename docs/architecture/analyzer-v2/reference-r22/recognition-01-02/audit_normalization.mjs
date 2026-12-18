// Node design reference: single runtime fold and UTF-16 mapping; no production dependency.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const d=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const seg=new Intl.Segmenter('ru',{granularity:'grapheme'});
function foldMap(s){
  let value='';const map=[];
  for(const {segment,index} of seg.segment(s)){
    const end=index+segment.length;
    for(const c of segment.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е')){
      if(/\p{White_Space}/u.test(c)){
        if(value.endsWith(' ')){map[map.length-1]=[map.at(-1)[0],end];continue;}
        if(!value)continue;
        value+=' ';map.push([index,end]);
      }else{value+=c;for(let i=0;i<c.length;i++)map.push([index,end]);}
    }
  }
  if(value.endsWith(' ')){value=value.slice(0,-1);map.pop();}
  return {value,map};
}
const idx=new Map();let links=0;
for(const e of d.entries)for(const f of e.forms){const {value,map}=foldMap(f);assert(value);assert.equal(value.length,map.length);const k=e.target.kind+':'+e.target.key;const v=idx.get(value)||new Set();v.add(k);idx.set(value,v);}
for(const [v,ks] of idx){links+=ks.size;const x=foldMap('😀 «'+v+'»');const at=x.value.indexOf(v,3);assert(at>=0);const a=x.map[at][0],b=x.map[at+v.length-1][1];assert.equal(foldMap(('😀 «'+v+'»').slice(a,b)).value,v);}
assert.equal(idx.size,2775);assert.equal(links,2961);assert.equal([...idx.values()].filter(x=>x.size>1).length,161);
for(const [raw,want] of [['  СЧЁТ\u00a0  ₽ ','счет ₽'],['е\u0308','е'],['😀','😀'],['ﬀ','ff'],['Ａ','a']]){const x=foldMap(raw);assert.equal(x.value,want);assert.equal(x.value.length,x.map.length);}
const x=foldMap('😀ﬀ');assert.deepEqual(x.map,[[0,2],[0,2],[2,3],[2,3]]);
const report={status:'design_normalization_reference',node:process.version,icu:process.versions.icu,forms:idx.size,links,collisions:[...idx.values()].filter(x=>x.size>1).length,fixtureChecks:6};
fs.writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n');console.log(report);
