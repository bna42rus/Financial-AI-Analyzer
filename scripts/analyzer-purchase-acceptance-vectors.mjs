// Independent dated ledger reference; no runtime finance imports.
export function buildPurchaseAcceptance(){
 const vs=['baseline','conversational','structural','boundary'];
 const fmt=n=>{const a=BigInt(n),v=a<0n?-a:a;return (a<0n?'−':'')+String(v/100n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+','+String(v%100n).padStart(2,'0')+' ₽';};
 const eq=(id,path,value)=>({id,path,op:'eq',value}),has=(id,value)=>({id,path:'answer.text',op:'contains',value}),abs=(id,path)=>({id,path,op:'absent'});
 const turn=(text,checks)=>({text,status:'explanation',route:'server',checks:[eq('mode','answer.mode','deterministic'),...checks,has('coverage','полнота выписок не подтверждена'),abs('no-write','answer.proposal')]});
 const standard=[],isolated=[];
 const add=(out,kind,link,i,t)=>out.push({id:kind+'-'+vs[i],links:[link],variant:vs[i],turns:[t]});
 // Frozen manual S-A values from the fixture specification, not product reads.
 const ledger=[
 ['2026-10-02','Магазин A',2400],['2026-10-05','Такси C',600],['2026-10-08','Магазин B',1600],['2026-10-11','Кафе D',1000],['2026-10-22','Связь E',500],
 ['2026-11-02','Магазин A',3000],['2026-11-04','Такси C',900],['2026-11-06','Магазин B',2000],['2026-11-20','Связь E',500],['2026-11-23','Кафе D',1200],['2026-11-29','Учебная покупка',200],
 ['2026-12-01','Магазин A',800],['2026-12-02','Такси C',300]
 ];
 const windows=[['2026-10-01','2026-10-31','за октябрь 2026'],['2026-11-01','2026-11-30','за ноябрь 2026'],['2026-12-01','2026-12-31','за декабрь 2026'],['2025-01-01','2025-01-31','за январь 2025']];
 const read=([from,through])=>ledger.filter(r=>r[0]>=from&&r[0]<=through);
 const total=rows=>rows.reduce((n,r)=>n+BigInt(r[2])*100n,0n);
 const sample=r=>r[0]+' '+r[1]+' — '+fmt(r[2]*100);
 for(let i=0;i<4;i++){
  const w=windows[i],q=['Какие покупки дороже медианного чека','Покажи покупки выше медианной суммы покупки','Найди покупки строго дороже медианного чека','Покажи покупки дороже медианы покупок'][i]+' '+w[2];
  const rows=read(w).sort((a,b)=>b[2]-a[2]),n=rows.length,checks=[];
  if(!n)checks.push(has('empty','Нет покупок для расчёта медианного чека.'));
  else {const m=n%2?rows[(n-1)/2][2]*100:(rows[n/2-1][2]+rows[n/2][2])*50,above=rows.filter(r=>r[2]*100>m);checks.push(has('median','Медианный чек: '+fmt(m)),has('strict-count','Покупок строго дороже: '+above.length+' из '+n+'.'),has('sum','Их сумма до возвратов: '+fmt(total(above))),has('exact-list',above.map(sample).join('; ')+'.'));}
  add(standard,'above-median','N20',i,turn(q,checks));
 }
 const topWindows=[windows[0],windows[1],['2026-10-01','2026-11-30','с 1 октября по 30 ноября 2026'],windows[2]];
 for(let i=0;i<4;i++){
  const w=topWindows[i],rows=read(w).sort((a,b)=>b[2]-a[2]),chosen=rows.slice(0,3),refund=w[0]<='2026-11-10'&&w[1]>='2026-11-10'?40000n:0n,linked=chosen.some(r=>r[0]==='2026-10-02')?refund:0n,gross=total(chosen),net=total(rows)-refund;
  const q=['Сколько я потратил бы без трех крупнейших покупок','Посчитай расходы без трёх самых дорогих покупок','Покажи чистые расходы без трех крупнейших покупок','Исключи из расчёта три крупнейшие покупки'][i]+' '+w[2];
  add(standard,'without-top-three','N21',i,turn(q,[has('original','Исходные чистые расходы: '+fmt(net)),has('count','Исключаем покупок: '+chosen.length+'.'),has('gross','Их валовая сумма: '+fmt(gross)),has('refund','Связанные уменьшения расходов в выбранном периоде: '+fmt(linked)),has('remaining','Чистые расходы без них: '+fmt(net-gross+linked)),has('exact-list',chosen.map(sample).join('; ')+'.'),has('unchanged','Операции не изменены.')]));
 }
 const pairs=[[windows[0],windows[1]],[windows[1],windows[2]],[['2026-10-01','2026-10-08','с 1 по 8 октября 2026'],['2026-10-09','2026-10-31','с 9 по 31 октября 2026']],[windows[3],windows[0]]];
 for(let i=0;i<4;i++){
  const [a,b]=pairs[i],first=read(a),second=read(b),x=total(first),y=total(second),n=BigInt(first.length),m=BigInt(second.length),delta=y-x;
  const round=(a,b)=>a<0n?-((-a+b/2n)/b):(a+b/2n)/b;
  const q=['Расходы на покупки выросли из-за частоты или среднего чека:','Сравни влияние количества покупок и среднего чека на расходы','Разложи изменение расходов на покупки на частоту и средний чек','Почему изменилась сумма покупок: частота или средний чек'][i]+' '+a[2]+' и '+b[2];
  const checks=[has('count','Покупок: '+n+' → '+m+'.'),has('totals','Сумма покупок до возвратов: '+fmt(x)+' → '+fmt(y)),has('delta','Изменение: '+fmt(delta))];
  if(n&&m){const freq=round((m-n)*x,n);checks.push(has('means','Средний чек: '+fmt(round(x,n))+' → '+fmt(round(y,m))),has('frequency','Влияние количества покупок: '+fmt(freq)),has('check','Влияние среднего чека: '+fmt(delta-freq)),has('not-causal','не доказательство причин'));}
  else checks.push(has('undefined','разложение на частоту и средний чек не определяется'));
  add(standard,'frequency-change','N60',i,turn(q,checks));
 }
 // Disposable additional March data; before/after values include a
 // linked 80 RUB return from a prior purchase, recorded in the later period.
 const specs=[
 ['с 1 по 5 марта 2026','с 10 по 15 марта 2026',300,420,3,1],
 ['с 1 по 3 марта 2026','с 10 по 11 марта 2026',300,500,3,1],
 ['с 1 по 2 марта 2026','с 10 по 15 марта 2026',200,420,2,1],
 ['с 1 по 5 марта 2026','с 20 по 25 марта 2026',0,0,0,0]
 ];
 for(let i=0;i<4;i++){
  const [a,b,x,y,n,m]=specs[i],q=['В каких магазинах траты выросли, а покупок стало меньше','Какие магазины: расходы выросли, число покупок снизилось','Найди магазины с ростом чистых расходов и снижением количества покупок','Где покупаю реже, но трачу больше'][i]+' '+a+' и '+b;
  const checks=[has('matched','Магазинов с ростом чистых расходов и снижением числа покупок: '+(i===3?0:1)+'.'),has('identity','Группировка по сохранённым названиям')];
  if(i!==3)checks.push(has('exact-merchant','Учебный магазин роста: '+fmt(x*100)+' → '+fmt(y*100)+', покупок '+n+' → '+m+'.'));
  add(isolated,'merchant-increase','N16',i,turn(q,checks));
 }
 isolated.push({id:'top-three-cutoff-tie',links:['N21'],variant:'boundary',turns:[turn('Посчитай расходы без трёх самых дорогих покупок с 1 по 3 марта 2026',[has('tie','На границе трёх крупнейших покупок одинаковая сумма.'),has('unchanged','итог не изменён')])]});
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-purchase-analysis',dataSet:'standard_ledger',corpus:'public_dev',scenarios:standard},{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-purchase-analysis',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios:isolated}];
}
