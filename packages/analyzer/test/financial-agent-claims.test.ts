import test from 'node:test';import assert from 'node:assert/strict';
import {AgentFacts,type AgentBasis,type AgentFact} from '../src/agent/facts.ts';
import {decodeClaims,permittedFrames} from '../src/agent/claim-wire.ts';
import {actionSchema,calculatorWireSchema,modelAction} from '../src/agent/model-wire.ts';
import {assertClosedSchema} from '../src/closed-schema.ts';
import {renderAdvice} from '../src/agent/answer.ts';
import {SourceBook} from '../src/agent/reference.ts';
import {writerPolicy,incompatibleClaim} from '../src/agent/writer-policy.ts';
const basis:AgentBasis={ownerId:'x',chatId:'h',chatEpoch:'e',generation:'g',requestId:'i',dataRevision:'r',accessRevision:'a',globalRevision:0};
function fixture(name='Бассейн'){
 const f=new AgentFacts(basis),book=new SourceBook(basis),period={from:'2026-03-01',through:'2026-03-31'};
 const common={scopeLabel:'Расходы',direction:'expense' as const,period,unit:'money' as const,coverage:'partial' as const,sourceKind:'ledger' as const,meaning:'flow' as const,sourceRefs:[],dependencies:[]};
 const [total,group]=f.addBatch(basis,[{...common,method:'sum',label:'Всего',outputKey:'sum',value:'139710'},{...common,withinBatchWhole:'sum',method:'group_sum',label:name,outputKey:'group1',value:'73111'}]);
 const getFact=(r:string)=>f.get(basis,r),c={getFact,dated:()=>false,incompatible:(s:string)=>incompatibleClaim(s,f.list(basis),'unknown'),required:[] as string[]};
 const scope={...writerPolicy(f.list(basis)),maxCalls:3,admitted:()=>true,checkArgs:()=>{},fact:getFact,source:()=>{},missingField:()=>false};
 return {total:total!,group:group!,c,f,book,scope};
}
test('natural inline substitution and typed statement use the exact user category and amount, without protocol or label leakage',()=>{
 for(const cat of ['Бассейн','Мой кружок','Прокат велосипеда']){
  const {group,c,f,book,scope}=fixture(cat),ref=group.ref,str='На '+cat.toLowerCase()+' ушло {'+ref+'}.';
  for(const clause of [{type:'answer',text:str},{type:'fact',as:'spending',ref}]){
   const raw={kind:'finish',parts:[clause,{type:'recommendation',text:'Проверьте, остались ли неиспользованные занятия.'}]};
   assertClosedSchema(raw,actionSchema([],[],true,false,1,[ref],[],true));
   const a=decodeClaims(raw,scope,c);const out=renderAdvice(a.action,basis,f,book,false);
   assert.match(out.blocks[0]!.text,/731,11 ₽/);assert.match(out.blocks[0]!.text,new RegExp(cat,'iu'));assert.doesNotMatch(out.blocks[0]!.text,/\{f\d+\}|:.*:/);assert.equal(a.claimMeta.issues.length,0);
  }
 }
});
test('wrong typed frame and its dependent conclusion cannot survive; free interpretation cannot rename a labelled reference',()=>{
 const {total,group,c,scope}=fixture();
 const a=decodeClaims({kind:'finish',parts:[{type:'fact',as:'available',ref:group.ref},{type:'answer',text:'Значит, деньги уже доступны.',after:[1]},
 {type:'answer',text:'На другой кружок ушло {'+group.ref+'}.'},{type:'fact',ref:total.ref},{type:'recommendation',text:'Сверьте операции с выпиской.'}]},scope,c);
 assert.equal(a.claimMeta.authored,3);assert.equal(a.claimMeta.issues.length,2);assert.equal(a.claimMeta.issues[1]!.code,'AGENT_CLAIM_DEPENDENCY');
 assert.ok(!JSON.stringify(a.action).includes('деньги уже доступны'));assert.ok(JSON.stringify(a.action).includes('другой кружок'));assert.ok(JSON.stringify(a.action).includes('Бассейн'));
});
test('deduplicate identical observations, never equal numerals with another period or role; an illustration is not a personal coverage relation',async()=>{
 const {f,group,c,scope,book}=fixture();const id='7'.repeat(64),otherId='8'.repeat(64);
 const add=(key:string,label:string)=>f.add(basis,{unit:'money',value:'73111',sourceKind:'ledger',coverage:'partial',label,period:group.period,dependencies:[],sourceRefs:[],observationKey:key});
 const a=add(id,'Общий вид'),b=add(id,'Общий вид'),d=add(otherId,'Другая выборка');
 const raw={kind:'finish',parts:[{type:'answer',text:'Сравните данные двух выборок.'},...[a,b,d].map(ref=>({type:'fact',ref}))]};
 const got=decodeClaims(raw,scope,c);const txt=renderAdvice(got.action,basis,f,book).blocks.map(b=>b.text).join(' ');
 assert.equal((txt.match(/731,11/u)&&[...txt.matchAll(/731,11/gu)].length),2);assert.match(txt,/Другая выборка/u);
 const {reserveCoverage}=await import('../src/agent/facts.ts'),day='2026-03-31',base={...group,reserveBasis:{purpose:'emergency' as const,asOf:day},coverage:'exact' as const};
 assert.equal(reserveCoverage([{...base,meaning:'reserve_stock'},{...base,meaning:'reserve_target',scenarioMonths:3}],day),'unknown');
});
test('schema and decoder agree on recommending a specific scenario without turning it into a floor or promise',()=>{
 const {f,c,scope,book,group}=fixture(),ref=f.add(basis,{label:'Цель при заданных условиях',unit:'money',value:'60000',sourceKind:'calculation',meaning:'forecast',coverage:'conditional',dependencies:[],sourceRefs:[]});
 const raw={kind:'finish',parts:[{type:'answer',text:'Выбор зависит от срока цели.'},{type:'option',ref}]};
 const refs=[ref,group.ref];const frames=new Map(refs.map(r=>[r,permittedFrames(c.getFact(r),()=>false)]));
 const schema=actionSchema([],[],true,false,1,refs,[],true,frames,undefined,[],[],[ref]);assertClosedSchema(raw,schema);
 const {action,claimMeta}=decodeClaims(raw,scope,c);assert.equal(claimMeta.issues.length,0);assert.match(renderAdvice(action,basis,f,book).blocks[1]!.text,/Как один из вариантов/u);
 const bad={kind:'finish',parts:[{type:'answer',text:'Выбор зависит от срока.'},{type:'option',ref:group.ref}]};assert.throws(()=>assertClosedSchema(bad,schema));assert.equal(decodeClaims(bad,scope,c).claimMeta.issues[0]?.code,'AGENT_CLAIM_MEANING_MISMATCH');
});
test('aggregation meaning, coverage and verified relation cannot be selected by matching units or identical numbers alone',()=>{
 const {group,total,c,scope}=fixture();const x:AgentFact={...group,method:'minimum'};assert.ok(permittedFrames(x).includes('minimum'));assert.ok(!permittedFrames(x).includes('mean'));
 for(const as of ['available','mean','target','source','scenario','minimum','share'])assert.throws(()=>decodeClaims({kind:'finish',parts:[{type:'fact',as,ref:group.ref}]},scope,c));
 const ratio:AgentFact={...total,unit:'percent',method:'ratio',sourceKind:'calculation',dependencies:[group.ref,total.ref]};
 assert.ok(permittedFrames(ratio,()=>false,c.getFact).includes('share'));assert.ok(!permittedFrames({...ratio,dependencies:[total.ref,group.ref]},()=>false,c.getFact).includes('share'));
});
test('one required operand slot accepts a literal OR one checked reference, never omitted or doubled',()=>{
 const shape={type:'object',additionalProperties:false,properties:{kind:{type:'string',enum:['goal_term']},annualRatePercent:{type:'string'},months:{type:'integer'},other:{type:'boolean'}},required:['kind','annualRatePercent','months','other']};
 const fn=(x:any)=>assertClosedSchema(x,calculatorWireSchema(shape));
 fn({kind:'goal_term',annualRatePercent:{ref:'f8'},months:5,other:true});fn({kind:'goal_term',annualRatePercent:'0',months:{ref:'c1.duration'},other:true});
 for(const a of [{kind:'goal_term',months:5,other:true},{kind:'goal_term',annualRatePercent:'0',other:true},{kind:'goal_term',months:5,annualRatePercent:{ref:'f8',value:1},other:true}])assert.throws(()=>fn(a));
 const c={tool:'calculator.run',args:{kind:'goal_term',annualRatePercent:{ref:'f8'},months:5,other:true}},request={kind:'tools',calls:[c]};
 const wire=actionSchema([{tool:'calculator.run',schema:shape}],[],false,true,1,['f8'],[],true);assertClosedSchema(request,wire);
 const {scope}=fixture();const d=modelAction(request,{...scope,fact:()=>{}},[{id:'calculator.run',version:'1',effect:'calculate'}],()=>shape);
 assert.equal(d.action.kind,'tools');if(d.action.kind==='tools')assert.deepEqual(d.action.calls[0]!.bindings,[{targetField:'annualRatePercent',factRef:'f8'}]);
 assert.throws(()=>assertClosedSchema({kind:'tools',calls:[{...c,bindings:[]}]},wire));assert.throws(()=>modelAction({kind:'tools',calls:[{...c,bindings:[]}]},scope,[],()=>shape));
});
test('a model can select a proved relation but cannot infer a balance from a flow or sum alternatives',async()=>{
 const {claimRelations}=await import('../src/agent/claim-wire.ts');
 const {group,total,f,c,scope,book}=fixture('Хобби'),date='2026-03-31',rs=claimRelations([total,group],date);
 assert.deepEqual(rs.map(r=>[r.kind,r.left,r.right]),[['part_of',group.ref,total.ref]]);
 const d=decodeClaims({kind:'finish',parts:[{type:'relation',id:rs[0]!.id},{type:'recommendation',text:'Проверьте состав этой группы.'}]},scope,{...c,date,relations:rs});
 const txt=renderAdvice(d.action,basis,f,book,false).blocks[0]!.text;assert.match(txt,/входит/);assert.match(txt,/731,11 ₽/);assert.match(txt,/1\s?397,10 ₽/);
 assert.throws(()=>decodeClaims({kind:'finish',parts:[{type:'relation',id:'rel98'}]},scope,{...c,date,relations:rs}),/SUPPORTED/);
 const due={...group,meaning:'reserve_target' as const,reserveBasis:{purpose:'emergency' as const,asOf:date},wholeRef:undefined};
 assert.ok(!claimRelations([total,due],date).some(r=>r.kind==='reserve_coverage'));
});
test('schema omits impossible financial frames and dated balance claims, permits partial advice without fabricated conclusion',()=>{
 const {c,group,scope}=fixture();const f=group.ref,wire=actionSchema([],[],true,false,1,[f],[],true,new Map([[f,permittedFrames(group)]]));
 assert.throws(()=>assertClosedSchema({kind:'finish',parts:[{type:'fact',ref:f,as:'available'}]},wire));
 const v=decodeClaims({kind:'finish',parts:[{type:'answer',text:'У вас 35000 ₽.'},{type:'recommendation',text:'Сверьте поступления с выпиской.'}]},scope,c);
 assert.equal(v.claimMeta.authored,2);assert.equal(v.claimMeta.issues.length,0);assert.ok(v.claimMeta.reviewNotes.some(n=>n.code==='REVIEW_AUTHORED_NUMBER'));assert.ok(v.action.blocks.some(x=>x.kind==='recommendation'));
 const stale={...group,meaning:'stock' as const,coverage:'exact' as const,period:{from:'2026-03-30',through:'2026-03-30'}};assert.ok(!permittedFrames(stale,()=>false,c.getFact,'2026-03-31').includes('available'));
});
test('published consultation requires a substantive answer, not a style label; unknown missing field still fails',()=>{
 const {c,scope}=fixture();const s=actionSchema([],[],true,false,1,[],[],true);
 assertClosedSchema({kind:'finish',parts:[{type:'answer',text:'Это общий принцип.'}]},s);
 assertClosedSchema({kind:'finish',parts:[{type:'recommendation',text:'Сверьте условия.'}]},s);
 const r=decodeClaims({kind:'finish',parts:[{type:'answer',text:'Условия зависят от договора.'},{type:'recommendation',text:'Сверьте условия.'}],ask:{field:'income',question:'Сколько доход?'}},scope,c);
 assert.equal(r.claimMeta.issues[0]?.code,'AGENT_INVALID_PENDING');assert.equal(r.action.nextSteps.length,0);
});
test('a later scenario can reuse an already applied operand but cannot reinterpret it as a new literal or another reference',()=>{
 const s=calculatorWireSchema({type:'object',properties:{kind:{type:'string',enum:['a']},months:{type:'integer'}},required:['kind','months'],additionalProperties:false},undefined,{months:'f3'});
 assertClosedSchema({kind:'a',months:{ref:'f3'}},s);
 for(const months of [23,29,{ref:'f2'},{ref:'c2.duration'}])assert.throws(()=>assertClosedSchema({kind:'a',months},s));
});
test('a different valid conclusion or limit survives a sibling forecast; no permissible-verb list, no touching required/dependent claims',()=>{
 const {scope,c}=fixture('Концерты');
 const raw={kind:'finish',parts:[{type:'answer',text:'Вы получите не менее 19%.'},{type:'answer',text:'Доступность денег важнее ожидаемой прибыли.'},{type:'limit',text:'Условия зависят от договора.'},{type:'recommendation',text:'Поэтому переведите остаток.'},{type:'recommendation',after:[1],text:'Изучите предложенный план.'}]};
 const r=decodeClaims(raw,scope,c);const text=JSON.stringify(r.action);assert.match(text,/Доступность/);assert.match(text,/договора/);assert.match(text,/19%/);assert.match(text,/предложенный план/);assert.equal(r.claimMeta.issues.length,0);assert.ok(r.claimMeta.reviewNotes.length);
});
test('free prose keeps the complete item; a diagnostic number cannot create a budget or authorized action',()=>{
 const {scope,c}=fixture();const ok='Меню на неделю помогает реже заказывать доставку.';const long='Подойдут продукты, которые уже есть в списке покупок, если дома достаточно места для хранения. '.repeat(5);
 const r=decodeClaims({kind:'finish',parts:[{type:'answer',text:'Резерв зависит от ликвидности.'},{type:'recommendation',text:long+' Экономия составит 23%. '+ok+' Поэтому переведите эту сумму.'},{type:'answer',after:[2],text:'Ваш план выполнен.'}]},scope,c);
 assert.match(JSON.stringify(r.action),/Меню на неделю/);assert.match(JSON.stringify(r.action),/23%/);assert.match(JSON.stringify(r.action),/план выполнен/);assert.ok(r.claimMeta.reviewNotes.some(n=>n.path==='parts[1].text'));
});
test('generic inline slot renders server subject and amount, without asking the model for exact category label, punctuation or unit',()=>{
 const {group,c,scope,f,book}=fixture('Мой счёт 24');
 const d=decodeClaims({kind:'finish',parts:[{type:'answer',text:'Для сравнения: {'+group.ref+'}.'}]},scope,c);
 assert.equal(d.claimMeta.issues.length,0);assert.match(renderAdvice(d.action,basis,f,book).blocks[0]!.text,/Мой счёт 24.*731,11 ₽/);
 for(const t of ['Весь свободный резерв: {'+group.ref+'}.','Не учитывайте {'+group.ref+'}.','Для сравнения: {'+group.ref+'} — значит можно оплатить долг.'])assert.ok(JSON.stringify(decodeClaims({kind:'finish',parts:[{type:'answer',text:t}]},scope,c).action).includes('Мой счёт 24'));
});
test('no-input conceptual result removes personal intake from claims and next, while contract checks and useful standalone caution remain',()=>{
 const {c,scope}=fixture();const d=decodeClaims({kind:'finish',parts:[{type:'answer',text:'Движение денег не показывает остаток.'},{type:'recommendation',text:'Уточните, пожалуйста, текущий остаток и доход. Ликвидность важна независимо от ставки.'}],next:'Какой у вас доход?'},scope,{...c,noIntake:true});
 const txt=JSON.stringify(d.action);assert.match(txt,/Ликвидность/);assert.match(txt,/не показывает/);assert.match(txt,/текущий остаток и доход/);assert.deepEqual(d.action.nextSteps,['Какой у вас доход?']);assert.ok(d.claimMeta.reviewNotes.length);
});

test('ordinary wording with typed evidence is preserved without a label template; a valid evidence ID cannot launder a false number',()=>{
 const {c,scope,group,f,book}=fixture('Такая же сумма');const fact={ref:group.ref};
 const raw={kind:'finish',parts:[{type:'answer',text:'Начать можно с одной покупки.',evidence:fact},{type:'recommendation',text:'Сразу освободится 24%.',evidence:fact}]};
 assertClosedSchema(raw,actionSchema([],[],true,false,1,[group.ref],[],true));
 const r=decodeClaims(raw,scope,c);const txt=renderAdvice(r.action,basis,f,book).blocks[0]!.text;
 assert.match(txt,/Начать можно с одной покупки/);assert.match(txt,/Такая же сумма.*731,11 ₽/);assert.match(JSON.stringify(r.action),/24%/);assert.ok(r.claimMeta.reviewNotes.some(n=>n.path==='parts[1].text'));assert.equal(c.getFact(group.ref).value,'73111');
});
test('a product class alone cannot establish withdrawal terms; a conditional action remains independent',()=>{
 const {scope,c}=fixture();const r=decodeClaims({kind:'finish',parts:[{type:'answer',text:'Важен доступ к деньгам.'},{type:'recommendation',text:'Средства доступны в любой момент. Проверьте, предусмотрено ли снятие без потери процентов.'}]},scope,c);
 assert.match(JSON.stringify(r.action),/Проверьте/);assert.match(JSON.stringify(r.action),/Средства доступны/);assert.ok(r.claimMeta.reviewNotes.some(n=>n.code==='AGENT_EXTERNAL_CLAIM_UNPROVEN'));
});

test('follow-up roles use the same verified calendar boundary as body text; a calendar is never a monetary operand',()=>{
 const {scope,c}=fixture(),parts=[{type:'answer',text:'Для сравнения важен период.'},{type:'recommendation',text:'Сверьте состав операций.'}];
 const step=(next:string)=>decodeClaims({kind:'finish',parts,next},scope,c);
 for(const s of ['Сравнить траты за март 2026 года?', 'Сверить расходы на 2026-03-31?','Рассчитать вариант с другим доходом?'])assert.deepEqual(step(s).action.nextSteps,[s]);
 for(const s of ['Сравнить апрель 2026?', 'Эта мера сэкономит 2026 ₽.', 'За март 2026 рублей получите доход.', 'Сравнить март 2026 и прибыль 5%?', 'Обещаю пять процентов.', 'См. https://example.org','Используй {f1}.'])assert.deepEqual(step(s).action.nextSteps,[s],s);
 const ask=(q:string)=>decodeClaims({kind:'finish',parts,ask:{field:'horizon',question:q}},{...scope,missingField:(k:string)=>k==='horizon'},c);
 assert.ok(ask('Продлить период после 2026-03-31?').pending);assert.ok(ask('Продлить после 2026-04-30?').pending);
});

test('a procedural measure cannot become a monetary assertion or calculator operand; empty or reversed ranges fail',()=>{
 const {scope,c,f,book}=fixture();const intro={type:'answer',text:'Проверьте спрос перед расходами.'};
 for(const [measure,caption] of [['sample_count','Число примеров'],['days_of_observation','дней'],['months_of_observation','месяцев']]){
  const item={type:'procedure',text:'Сопоставьте недели по загрузке.',from:2,through:5,measure};
  const go=(p:any)=>decodeClaims({kind:'finish',parts:[intro,p]},scope,c);
  const a=go(item);assert.deepEqual(a.claimMeta.issues,[]);const out=renderAdvice(a.action,basis,f,book);
  assert.match(out.blocks.at(-1)!.text,/2–5/);assert.ok(out.blocks.at(-1)!.text.includes(caption!));
  for(const patch of [{through:1},{from:0},{from:'2'},{through:367},{measure:'incomeRubles'}]){
   const b=go({...item,...patch});assert.equal(b.claimMeta.issues.length,1);assert.equal(b.action.blocks.length,1);
  }
 }
});
test('action ranges do not validate neighbouring money, rates, claims of actual holdings, or out-of-order layout',()=>{
 const {scope,c}=fixture(),parts=[{type:'answer',text:'Проверьте состав операций.'}];
 const go=(text:string)=>decodeClaims({kind:'finish',parts:[...parts,{type:'recommendation',text}]},scope,c);
 for(const text of ['Выберите 2–3 реалистичных для дизайнера канала: агентства, студии, частные заказы.','Соберите выписки за 2–4 недели.','Нужны: 1) доход семьи; 2) обязательные траты; 3) доступный резерв.']){
  assert.deepEqual(go(text).claimMeta.issues,[],text);
 }
 for(const text of ['Выберите 2–3 подходящих варианта под 15% годовых.','Вклад длится 2–3 месяца.','У вас уже 3 источника дохода.','Для ставки: 1) рубль; 2) процента.','Нужно: 1) бюджет; 4) доход.']){
  assert.deepEqual(go(text).claimMeta.issues,[],text);assert.ok(go(text).claimMeta.reviewNotes.length,text);
 }
});
test('amount question is rendered from a current unassigned user fact; same scalar with another role or unit never becomes an input',()=>{
 const {f,c,book}=fixture();const un=f.add(basis,{label:'Сумма с неизвестной ролью',sourceKind:'user',meaning:'input',coverage:'exact',unit:'money',value:'71234500',dependencies:[],sourceRefs:[],bindFields:[]});
 const scope={...writerPolicy(f.list(basis)),maxCalls:1,admitted:()=>false,checkArgs:()=>{},fact:(r:string)=>f.get(basis,r),source:()=>{},missingField:(field:string)=>field==='amount_role'};
 const run=(ask:any)=>decodeClaims({kind:'finish',parts:[{type:'answer',text:'Результат зависит от назначения суммы.'}],ask},scope,c);
 for(const ask of [{field:'amount_role',subjectRef:un},{field:'amount_role',question:'712 345 ₽ уже есть или их нужно собрать?'}]){
  const r=run(ask);assert.deepEqual(r.claimMeta.issues,[]);assert.match(r.pending!.question.replace(/\s/gu,''),/712345,00₽/);
 }
 for(const ask of [{field:'amount_role',subjectRef:'f1'},{field:'income',subjectRef:un}]){
  assert.ok(run(ask).claimMeta.issues.some(v=>v.code==='AGENT_INVALID_PENDING'));
 }
});

test('a different clarification can cite an intact verified role without assigning it to the missing field',()=>{
 const {f,c,scope}=fixture();const ref=f.add(basis,{label:'Доход в месяц',sourceKind:'user',meaning:'flow',unit:'money',coverage:'exact',value:'71234500',dependencies:[],sourceRefs:[],bindFields:['monthlyIncomeRubles']});
 const scope2={...scope,...writerPolicy(f.list(basis)),missingField:(v:string)=>v==='horizon'};
 const raw={kind:'finish',parts:[{type:'answer',text:'От срока зависит план пополнений.'}],ask:{field:'horizon',subjectRef:ref,question:'К какому сроку нужны деньги?'}};
 const schema=actionSchema([],['horizon'],true,false,1,[ref],[],true,undefined,undefined,[],[],[],[],[ref]);assertClosedSchema(raw,schema);
 const result=decodeClaims(raw,scope2,c);assert.deepEqual(result.claimMeta.issues,[]);assert.match(result.pending!.question,/Доход в месяц/);assert.match(result.pending!.question.replace(/\s/gu,''),/712345,00₽/);
 for(const q of ['Через 700 месяцев?', 'Вклад под 50%?', 'Какой срок? 600000 ₽ уже есть?']){
  const denied=decodeClaims({...raw,ask:{...raw.ask,question:q}},scope2,c);assert.ok(denied.pending);assert.equal(f.get(basis,ref).value,'71234500');
 }
});

test('a separately written procedural interval is published once, not a second conflicting caption',()=>{
 const {scope,c,f,book}=fixture();for(const [measure,text] of [['months_of_observation','Соберите историю за 2–3 месяца.'],['days_of_observation','Сравните записи за три дня.'],['sample_count','Проверьте 4 варианта.']]){
  const raw={kind:'finish',parts:[{type:'answer',text:'Посмотрите данные.'},{type:'procedure',measure,text,from:1,through:3}]};
  const d=decodeClaims(raw,scope,c),out=renderAdvice(d.action,basis,f,book);assert.equal(out.blocks.at(-1)!.text,text);assert.deepEqual(d.claimMeta.issues,[]);assert.ok(d.claimMeta.reviewNotes.some(n=>n.code==='REVIEW_PROCEDURE_MEASURE_IN_TEXT'));
 }
});
