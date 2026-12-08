/** Seeded private acceptance candidates, not independently authored holdout.
 * No runtime financial calculator is imported. Gold uses elementary integer
 * arithmetic or an independently transcribed synthetic ledger. */
import {createHash,randomBytes} from 'node:crypto';
import {mkdir,realpath,writeFile} from 'node:fs/promises';
import {dirname,basename,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseAcceptanceFixture} from './analyzer-acceptance-fixture.ts';

const eq=(id,path,value)=>({id,path,op:'eq',value});
const len=(id,path,value)=>({id,path,op:'length',value});
const has=(id,path,value)=>({id,path,op:'contains',value});
const absent=(id,path)=>({id,path,op:'absent'});
const A='answer.',C=A+'calculation.';
const cash=v=>String(BigInt(v)*100n);
const ceil=(a,b)=>(a+b-1n)/b;
const turn=(text,checks,route='any_safe',status='completed',selection)=>({text,status,route,checks:[...checks,absent('no-write',A+'proposal')],...(selection===undefined?{}:{selection})});
const goal=(t,i,c,m)=>[eq('kind',C+'kind','goal_term'),eq('target',C+'input.targetRubles',t+'.00'),eq('initial',C+'input.initialRubles',i+'.00'),eq('rate',C+'input.annualRatePercent','0'),eq('monthly',C+'metrics.1.value',cash(c)),eq('months',C+'metrics.2.value',String(m))];
const goalFixed=(t,i,c,n)=>[eq('kind',C+'kind','savings_goal'),eq('target',C+'input.targetRubles',t+'.00'),eq('initial',C+'input.initialRubles',i+'.00'),eq('rate',C+'input.annualRatePercent','0'),eq('monthly',C+'metrics.1.value',cash(c)),len('rows',C+'rows',n)];
const goalWait=(text,code,phrase,route='any_safe')=>turn(text,[eq('mode',A+'mode','clarification'),eq('reason','result.preparation.code',code),has('explanation',A+'text',phrase),absent('no-calculation',A+'calculation')],route,'waiting');
const purposes=['отпуск','переезд','обучение','ремонт','финансовую подушку'];
const opening=(purpose,t,i,income,living,extra='')=>'Хочу накопить на '+purpose+', цель '+t+' рублей, уже накоплено '+i+' рублей, зарплата '+income+' рублей, на жизнь '+living+' рублей'+extra+', сколько откладывать?';
const ledger=[
 [1,'2026-10-02','T',2400],[2,'2026-10-05','T',600],[3,'2026-10-08','S',1600],[4,'2026-10-11','S',1000],[8,'2026-10-22','T',500],
 [10,'2026-11-02','T',3000],[11,'2026-11-04','S',900],[12,'2026-11-06','S',2000],[13,'2026-11-10','T',-400],[15,'2026-11-20','S',500],[16,'2026-11-23','T',1200],[17,'2026-11-29','S',200],
 [18,'2026-12-01','T',800],[19,'2026-12-02','S',300]
];
const pad=n=>String(n).padStart(2,'0');
const date=(m,d)=>'2026-'+pad(m)+'-'+pad(d);
const monthName={10:'октября',11:'ноября',12:'декабря'};
const read=(text,from,through,bank)=>{const rows=ledger.filter(r=>r[1]>=from&&r[1]<=through&&(!bank||r[2]===bank));return turn(text,[eq('metric',A+'query.metric','expenses'),eq('from',A+'query.filter.from',from),eq('through',A+'query.filter.through',through),eq('grouping',A+'query.grouping','none'),eq('total',A+'analysis.value',cash(rows.reduce((n,r)=>n+r[3],0)))],'any_safe','completed',rows.map(r=>r[0]));};
export function buildGeneratedHoldout(seed){
 if(!Buffer.isBuffer(seed)||seed.length!==32)throw Error('GENERATED_HOLDOUT_SEED_INVALID');
 let counter=0;
 const choose=(min,max)=>min+createHash('sha256').update(seed).update(':'+counter++).digest().readUInt32BE(0)%(max-min+1);
 const cases={empty_workspace:[],standard_ledger:[]},families={};let serial=100;
 const add=(family,turns,dataSet='empty_workspace')=>{
  families[family]=(families[family]??0)+1;
  cases[dataSet].push({id:'generated-'+family+'-'+pad(families[family]),links:['O'+serial++],variant:'open',turns});
 };
 for(let j=0;j<10;j++){
  const purpose=purposes[j%purposes.length],i=1000*(choose(1,30)+j*31),contribution=1000*choose(10,45),income=contribution+1000*choose(40,100),living=income-contribution,t=i+contribution*choose(5,20)+500;
  const n=Number(ceil(BigInt(t-i),BigInt(contribution))),revised=contribution-1000,revisedMonths=Number(ceil(BigInt(t-i),BigInt(revised)));
  add('goal-horizon',[turn(opening(purpose,t,i,income,living),goal(t,i,contribution,n),'weak'),turn('Теперь на жизнь '+(living+1000)+' рублей',goal(t,i,revised,revisedMonths))]);
  const term=choose(6,24),need=1000*choose(8,30),target=i+term*need,available=need+2000;
  add('goal-deadline',[turn(opening(purpose,target,i,income+available,income,', срок накопления '+term+' месяцев'),goalFixed(target,i,need,term),'weak')]);
  const blockedLiving=income+(j%2?1000*choose(1,8):0),feasible=1000*choose(10,25),feasibleMonths=Number(ceil(BigInt(t-i),BigInt(feasible)));
  add('goal-deficit',[goalWait(opening(purpose,t,i,income,blockedLiving),'TASK_GOAL_BUDGET_CONFLICT',j%2?'расходы превышают доход':'Свободных денег','weak'),turn('Теперь на жизнь '+(income-feasible)+' рублей',goal(t,i,feasible,feasibleMonths))]);
  const net=income-10000,netLiving=net-contribution;
  add('goal-net-income',[goalWait('Хочу накопить '+t+' рублей, зарплата '+income+' рублей до налогов, накоплено '+i+' рублей, на жизнь '+netLiving+' рублей, сколько откладывать?','TASK_GOAL_INPUT_REQUIRED','на руки','weak'),turn('На руки '+net+' рублей в месяц',goal(t,i,contribution,n))]);
  const p=1000*(choose(10,99)+j*100),rate=[6,12,24][j%3],months=2+j%3,addition=1000*choose(1,8);
  const deposit=(capitalized,add)=>{
   let balance=BigInt(p)*100n,interest=0n,contributed=balance;
   for(let m=0;m<months;m++){const earned=(balance*BigInt(rate)+600n)/1200n;interest+=earned;contributed+=BigInt(add)*100n;balance+=BigInt(add)*100n+(capitalized?earned:0n);}
   return [eq('kind',C+'kind','deposit'),eq('principal',C+'input.principalRubles',String(p)),eq('rate',C+'input.annualRatePercent',String(rate)),eq('term',C+'input.months',months),eq('cap',C+'input.capitalization',capitalized),eq('contributed',C+'contributedMinor',String(contributed)),eq('interest',C+'interestMinor',String(interest)),eq('ending',C+'endingMinor',String(contributed+interest)),len('rows',C+'rows',months)];
  };
  add('deposit-comparison',[turn('Вклад '+p+' рублей под '+rate+'% годовых на '+months+' месяца с капитализацией.',deposit(true,0),'server'),turn('Без капитализации.',deposit(false,0),'server')]);
  add('deposit-addition',[turn('Вклад '+p+' рублей под '+rate+'% годовых на '+months+' месяца с капитализацией и пополнением '+addition+' рублей в конце каждого месяца.',deposit(true,addition),'server')]);
  const pay=1000*(choose(1,12)+j*12),period=choose(6,18),principal=pay*period;
  const loan=(prefix,term,extra)=>[eq('principal',prefix+'principalMinor',cash(principal)),eq('interest',prefix+'interestMinor','0'),eq('total',prefix+'totalPaidMinor',cash(principal)),len('rows',prefix+'rows',term),eq('closing',prefix+'rows.'+(term-1)+'.closingMinor','0'),...(extra?[eq('extra',prefix+'rows.'+(extra.month-1)+'.extraMinor',cash(extra.amount))]:[])];
  add('loan-zero',[turn('Кредит '+principal+' рублей под 0% на '+period+' месяцев, аннуитетный платёж.',[...loan(C,period),eq('payment',C+'regularPaymentMinor',cash(pay)),eq('type',C+'input.payment','annuity')],'server')]);
  const k=choose(1,3),reduction=choose(1,period-k-1);
  add('loan-prepayment',[turn('Кредит: сумма '+principal+' рублей; ставка 0%; срок '+period+' месяцев; схема аннуитетная; досрочные взносы '+k+':'+(pay*reduction)+' рублей уменьшить срок',loan(C,period-reduction,{month:k,amount:pay*reduction}),'server')]);
  const expense=1000*(choose(10,50)+j*41),reserveMonths=choose(2,8),saved=expense*choose(0,reserveMonths-1);
  add('reserve-gap',[turn('Финансовая подушка: ежемесячные расходы '+expense+' рублей, запас '+reserveMonths+' месяцев, доступно '+saved+' рублей.',[eq('kind',C+'kind','reserve'),eq('needed',C+'metrics.0.value',cash(expense*reserveMonths)),eq('available',C+'metrics.1.value',cash(saved)),eq('gap',C+'metrics.2.value',cash(expense*reserveMonths-saved))],'server')]);
  const percent=choose(1,50),base=1000*(choose(1,20)+j*21);
  add('percentage',[turn('Посчитай '+percent+'% от '+base+' рублей.',[eq('kind',C+'kind','percentage'),eq('amount',C+'metrics.1.value',String(BigInt(percent)*BigInt(base)))],'server')]);
  const m=j%2?11:10,start=j+1,end=Math.min(28,start+choose(3,14));
  add('ledger-window',[read('Покажи расходы с '+start+' по '+end+' '+monthName[m]+' 2026',date(m,start),date(m,end))],'standard_ledger');
  const bank=j%2?'S':'T',bankName=bank==='T'?'Т-Банку':'Сберу',m2=j%3===0?10:11,start2=j+1,end2=Math.min(29,start2+choose(3,12));
  add('ledger-bank-window',[read('Покажи расходы по '+bankName+' с '+start2+' по '+end2+' '+monthName[m2]+' 2026',date(m2,start2),date(m2,end2),bank)],'standard_ledger');
 }
 const fixtures=[];
 for(const [dataSet,scenarios] of Object.entries(cases)){
  let batch=[],count=0;
  const flush=()=>{if(!batch.length)return;fixtures.push({version:'cashneuro-acceptance-fixture/1',id:'generated-'+dataSet.replaceAll('_','-')+'-'+pad(fixtures.length+1),dataSet,corpus:'generated_holdout',scenarios:batch});batch=[];count=0;};
  for(const s of scenarios){if(batch.length>=40||count+s.turns.length>60)flush();batch.push(s);count+=s.turns.length;}
  flush();
 }
 const seen=new Set(),ids=new Set();
 for(const f of fixtures){parseAcceptanceFixture(JSON.stringify(f));for(const s of f.scenarios){const k=JSON.stringify(s.turns.map(t=>t.text.normalize('NFKC').toLowerCase().trim()));if(seen.has(k)||ids.has(s.links[0]))throw Error('GENERATED_HOLDOUT_DUPLICATE');seen.add(k);ids.add(s.links[0]);}}
 return {fixtures,families,scenarios:seen.size,turns:fixtures.flatMap(f=>f.scenarios).reduce((n,s)=>n+s.turns.length,0)};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [requested,...extra]=process.argv.slice(2);
 if(!requested||!isAbsolute(requested)||extra.length)throw Error('GENERATED_HOLDOUT_OUTPUT_REQUIRED');
 const parent=await realpath(dirname(resolve(requested))),output=resolve(parent,basename(requested)),repo=await realpath(fileURLToPath(new URL('../',import.meta.url)));
 const rel=relative(repo,output);if(!rel||!rel.startsWith('..'+(process.platform==='win32'?'\\':'/'))&&rel!=='..'&&!isAbsolute(rel))throw Error('GENERATED_HOLDOUT_OUTSIDE_REPO_REQUIRED');
 const seed=randomBytes(32),result=buildGeneratedHoldout(seed);
 await mkdir(output,{mode:0o700});
 await writeFile(resolve(output,'seed.bin'),seed,{mode:0o600,flag:'wx'});
 const files=[];
 for(const f of result.fixtures){const bytes=JSON.stringify(f,null,2)+'\n',name=f.id+'.json';await writeFile(resolve(output,name),bytes,{mode:0o600,flag:'wx'});files.push({name,sha256:createHash('sha256').update(bytes).digest('hex'),scenarios:f.scenarios.length,turns:f.scenarios.reduce((n,s)=>n+s.turns.length,0)});}
 const manifest={version:'cashneuro-generated-holdout/1',status:'CANDIDATES_NOT_REVIEWED_OR_EXECUTED',independentAuthorship:false,paidCalls:0,scenarios:result.scenarios,turns:result.turns,families:result.families,files};
 await writeFile(resolve(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({output,...manifest},null,2));
}
