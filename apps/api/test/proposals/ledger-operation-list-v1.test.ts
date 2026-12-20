import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {draftCanReplayList,draftChoiceVersion,draftProjectOperationList,draftResolveOutputChoice,draftRowsVersion,
 maxRows,type DraftCompleteSelection,type DraftPending} from './ledger-operation-list-v1.ts';

const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const hex=(c:string)=>c.repeat(64);
const basis:DraftPending['scope']={ownerId:'owner-synthetic',generation:id(1),chatId:id(2),chatEpoch:id(3),timezone:'Europe/Moscow',
 dataRevision:'8',accessRevision:'2',erasureRevision:'1',globalRevision:'0',globalSnapshotDigest:hex('1'),accountsDigest:hex('2'),
 registryDigest:hex('3'),policyDigest:hex('4'),kind:'unfiltered_owned_workspace'};
const selector:DraftPending['selector']={metric:'expenses',window:{axis:'operation_date',start:'2026-10-01',end:'2026-11-01'}};
const pending:DraftPending={version:draftChoiceVersion,questionId:id(4),sourceDigest:hex('5'),scope:basis,selector,choices:['total','rows'],
 openedAt:'2026-12-20T14:00:00.000Z',expiresAt:'2026-12-20T14:15:00.000Z'};
const now='2026-12-20T14:10:00.000Z';
// Identity in this fixture merely stands for the verified signed record
// read under lock. A copied candidate must not grant authority.
const currentChoice={authorized:true,scope:basis,now,activeHeadId:pending.questionId,verifySignedActiveQuestion:(p:DraftPending)=>p===pending};
const resolve=(original:string)=>draftResolveOutputChoice(pending,original,pending.questionId,currentChoice);

function observed(rows:DraftCompleteSelection['rows'],selected=selector){
 const full:DraftCompleteSelection={scope:basis,selector:selected,cutoff:now,quality:'complete_operation_window',sourceExpiresAt:'2026-12-20T14:20:00.000Z',
  coverageAccountsDigest:basis.accountsDigest,manifestDigest:hex('a'),populationIds:rows.map(r=>r.operationId).sort(),
  coverageFileIds:[id(6),id(7)],linkedTransactionIds:[id(9)],linkedFileIds:[id(8)],rows,
  independentTotalMinor:rows.reduce((s,r)=>s+BigInt(r.contributionMinor),0n).toString()};
 const attached={transactionIds:[id(9),...full.populationIds].sort(),fileIds:[id(6),id(7),id(8)]};
 const current={authorized:true,scope:basis,now:'2026-12-20T14:11:00.000Z',selector:selected,verifySameSnapshotEvidence:(e:DraftCompleteSelection)=>e===full};
 return {full,attached,current};
}
const rows:DraftCompleteSelection['rows']=[
 {operationId:id(10),day:'2026-10-11',contributionMinor:'34100'},
 {operationId:id(11),day:'2026-10-12',contributionMinor:'-10100'},
 {operationId:id(12),day:'2026-10-11',contributionMinor:'34100'},
 {operationId:id(13),day:'2026-10-11',contributionMinor:'0'},
];

test('draft C06 chooses one output only and binds no values or launch rights',()=>{
 for(const [text,choice] of [['Сумму','total'],['общую сумму.','total'],['Список операций?','rows'],['СПИСОК','rows']] as const)
  assert.deepEqual(resolve(text),{version:draftChoiceVersion,choice,parentId:pending.questionId,selector});
 for(const text of ['Первый вариант','Да','Список и сумму','Список покупок','Список по Сберу','Сумму в долларах','Список за сентябрь',
  'Сумму этих операций','Покажи список операций','Сумму\n','«Сумму»','Отмени','Сумму​'])assert.equal(resolve(text),null,text);
});

test('draft C06 refuses copied, moved, expired, malformed or no longer active origin',()=>{
 for(const key of ['ownerId','generation','chatId','chatEpoch','dataRevision','accessRevision','erasureRevision','globalRevision',
  'globalSnapshotDigest','accountsDigest','registryDigest','policyDigest','timezone','kind'] as const){
  const changed=key==='timezone'?'Etc/UTC':key==='kind'?'filtered':key.endsWith('Digest')?hex('c'):key.endsWith('Revision')?'12':id(15);
  assert.equal(draftResolveOutputChoice(pending,'Список',pending.questionId,{...currentChoice,scope:{...basis,[key]:changed}}),null,key);
 }
 for(const state of [{activeHeadId:id(17)},{authorized:false},{now:'2026-12-20T14:15:00.000Z'},{now:'2026-12-20T13:59:59.999Z'}])
  assert.equal(draftResolveOutputChoice(pending,'Список',pending.questionId,{...currentChoice,...state}),null);
 assert.equal(draftResolveOutputChoice({...pending},'Список',pending.questionId,currentChoice),null);
 assert.equal(draftResolveOutputChoice(pending,'Список',id(22),currentChoice),null);
 const structuralOnly={...currentChoice,verifySignedActiveQuestion:()=>true};
 for(const wrong of [{...pending,choices:['rows','total']},{...pending,amount:'1210'},{...pending,expiresAt:'2026-12-20T14:16:00.000Z'},
  {...pending,version:'cashneuro-existing-unsigned-clarification/1'},
  {...pending,selector:{...selector,window:{...selector.window,start:'2026-09-31'}}},
  {...pending,selector:{...selector,window:{...selector.window,axis:'posted_date'}}},
  {...pending,selector:{...selector,window:{...selector.window,start:'2024-01-01'}}},
  {...pending,selector:{...selector,window:{...selector.window,end:'2026-12-21'}}}])
  assert.equal(draftResolveOutputChoice(wrong,'Список',pending.questionId,structuralOnly),null);
});

test('draft bounds the civil period under the current profile calendar (366 days, no incomplete local today)',()=>{
 const dateChoice=(timezone:string,start:string,end:string)=>{
  const scoped={...basis,timezone};
  const p:DraftPending={...pending,scope:scoped,selector:{...selector,window:{axis:'operation_date',start,end}},
   openedAt:'2026-12-01T00:01:00.000Z',expiresAt:'2026-12-01T00:16:00.000Z'};
  return draftResolveOutputChoice(p,'Список',p.questionId,{...currentChoice,scope:scoped,
   now:'2026-12-01T00:02:00.000Z',verifySignedActiveQuestion:x=>x===p});
 };
 assert.ok(dateChoice('Etc/UTC','2026-11-01','2026-12-01'));
 assert.equal(dateChoice('America/New_York','2026-11-01','2026-12-01'),null);
 assert.ok(dateChoice('Etc/UTC','2024-01-01','2025-01-01'));
 assert.equal(dateChoice('Etc/UTC','2024-01-01','2025-01-02'),null);
 assert.equal(dateChoice('Etc/UTC','2024-02-01','2024-02-01'),null);
});

test('draft exact list is metric contribution, not original bank amount; equal rows remain distinct',()=>{
 const f=observed(rows),p=draftProjectOperationList(f.full,f.attached,f.current);
 assert.deepEqual(p,{version:draftRowsVersion,metric:'expenses',from:'2026-10-01',through:'2026-10-31',rows:[
  {day:'2026-10-12',contributionMinor:'-10100'}, {day:'2026-10-11',contributionMinor:'0'},
  {day:'2026-10-11',contributionMinor:'34100'}, {day:'2026-10-11',contributionMinor:'34100'}]});
 const reversed=observed([...rows].reverse());assert.deepEqual(draftProjectOperationList(reversed.full,reversed.attached,reversed.current),p);
 for(const row of rows)assert.ok(!JSON.stringify(p).includes(row.operationId));
 const income=observed([{operationId:id(22),day:'2026-10-31',contributionMinor:'350000'}],{...selector,metric:'income'});
 assert.equal(draftProjectOperationList(income.full,income.attached,income.current)?.metric,'income');
 assert.equal(draftProjectOperationList(income.full,income.attached,{...income.current,selector}),null);
});

test('draft cap is all-or-refuse, and empty rows are not missing evidence',()=>{
 const max=Array.from({length:maxRows},(_,i)=>({operationId:id(100+i),day:'2026-10-08',contributionMinor:String(1000+i)}));
 for(const n of [0,maxRows,maxRows+1]){
  const bucket=[...max,{operationId:id(250),day:'2026-10-14',contributionMinor:'251'}].slice(0,n);
  const f=observed(bucket),p=draftProjectOperationList(f.full,f.attached,f.current);
  if(n>maxRows)assert.equal(p,null);else assert.equal(p?.rows.length,n);
 }
 const empty=observed([]);
 assert.equal(draftProjectOperationList({...empty.full,coverageFileIds:[]},empty.attached,empty.current),null);
 assert.equal(draftProjectOperationList(empty.full,empty.attached,{...empty.current,verifySameSnapshotEvidence:()=>false}),null);
 const f=observed(rows);assert.equal(draftProjectOperationList({...f.full,quality:'observed'},f.attached,f.current),null);
});

test('draft refuses wrong contribution, duplicated source, omitted link closure, stale coverage and overbroad public shape',()=>{
 const f=observed(rows), structural={...f.current,verifySameSnapshotEvidence:()=>true};
 for(const e of [
  {...f.full,rows:rows.slice(1)}, {...f.full,rows:[...rows.slice(0,3),rows[2]]},
  {...f.full,rows:[...rows.slice(0,3),{...rows[3],operationId:id(30)}]},
  {...f.full,rows:[...rows.slice(0,3),{...rows[3],day:'2026-11-01'}]},
  {...f.full,rows:[...rows.slice(0,3),{...rows[3],contributionMinor:'0,01'}]},
  {...f.full,rows:[...rows.slice(0,3),{...rows[3],contributionMinor:'3'}]},
  {...f.full,rows:[...rows.slice(0,3),{...rows[3],purchaseMinor:'41200'}]},
  {...f.full,rows:[...rows.slice(0,3),{...rows[3],merchant:'name'}]},
  {...f.full,coverageAccountsDigest:hex('f')},{...f.full,cutoff:'2026-12-20T14:12:00.000Z'},
  {...f.full,sourceExpiresAt:structural.now},{...f.full,query:{kind:'purchase'}},
 ])assert.equal(draftProjectOperationList(e,f.attached,structural),null);
 for(const d of [{...f.attached,transactionIds:f.attached.transactionIds.slice(1)},
  {...f.attached,fileIds:f.attached.fileIds.slice(0,2)},
  {...f.attached,fileIds:[...f.attached.fileIds,id(22)]}])assert.equal(draftProjectOperationList(f.full,d,f.current),null);
 assert.equal(draftProjectOperationList(f.full,f.attached,{...f.current,authorized:false}),null);
 assert.equal(draftProjectOperationList(f.full,f.attached,{...f.current,scope:{...basis,accessRevision:'3'}}),null);
});

test('draft replay uses current authorization, exact authenticated body, manifest and visible bytes, not pending authority',()=>{
 const f=observed(rows),fresh=draftProjectOperationList(f.full,f.attached,f.current);
 const saved={requestId:id(31),requestDigest:hex('b'),answerId:id(32),scope:basis,manifestDigest:f.full.manifestDigest,publicProjection:fresh};
 const repeat={requestId:saved.requestId,requestDigest:saved.requestDigest};
 const current={...f.current,activeAnswerId:saved.answerId,verifySignedResult:(v:unknown)=>v===saved};
 const read=(state=current,r=repeat)=>draftCanReplayList(saved,r,state,f.full,f.attached);
 assert.equal(read(),true);
 assert.equal(read({...current,now:'2026-12-20T14:16:00.000Z'}),true,'finished replay does not inherit the question expiry');
 assert.equal(read({...current,authorized:false,verifySignedResult:()=>assert.fail('unauthorized replay must not verify a record')}),false);
 assert.equal(read(current,{...repeat,requestDigest:hex('c')}),false);
 assert.equal(read(current,{...repeat,requestId:id(37)}),false);
 for(const invalid of [{activeAnswerId:id(39)},{now:f.full.sourceExpiresAt},{verifySignedResult:()=>false},
  {verifySameSnapshotEvidence:()=>false},{scope:{...basis,erasureRevision:'2'}}])assert.equal(read({...current,...invalid}),false);
 const wrongProjection={...saved,publicProjection:{...fresh,rows:[]}};
 assert.equal(draftCanReplayList(wrongProjection,repeat,{...current,verifySignedResult:()=>true},f.full,f.attached),false);
 const wrongManifest={...saved,manifestDigest:hex('9')};
 assert.equal(draftCanReplayList(wrongManifest,repeat,{...current,verifySignedResult:()=>true},f.full,f.attached),false);
});
