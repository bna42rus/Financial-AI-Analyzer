import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {acceptsArchivePilotCompletion,archivePilotUnavailable,createArchivePilotReadback,readArchivePilotState} from './recognition-exact-unified-archive-browser.mjs';

const headers=new Headers({'cache-control':'private, no-store','content-type':'application/json; charset=utf-8'});
const confirmed={status:'current_verified',text:'Чистые расходы по двум сверенным периодам.\nСумма: 350 ₽ → 400 ₽.'};
test('trigger acknowledgement is exactly one completed flag, not an answer or saved request',()=>{
 assert.equal(acceptsArchivePilotCompletion(200,headers,{status:'completed'}),true);
 assert.equal(acceptsArchivePilotCompletion(409,headers,{status:'completed'}),false);
 assert.equal(acceptsArchivePilotCompletion(200,headers,{status:'completed',answer:confirmed.text}),false);
 assert.equal(acceptsArchivePilotCompletion(200,headers,{status:'completed',id:'not-returned'}),false);
 assert.equal(acceptsArchivePilotCompletion(200,new Headers(),{status:'completed'}),false);
});
test('only exact current no-store typed state authorizes literal text, never an old reply or extra field',()=>{
 assert.equal(readArchivePilotState(200,headers,confirmed),confirmed.text);
 for(const body of [
  {...confirmed,status:'unavailable'},{...confirmed,status:'historical_read_only'},{...confirmed,receipt:'hidden'},
  {answer:{text:confirmed.text},result:{status:'ok'}},{...confirmed,text:'   '},
  {...confirmed,text:'Источник 11111111-1111-4111-8111-111111111111'},
  {...confirmed,text:'Квитанция '+ 'a'.repeat(64)},{...confirmed,text:'x\u0000y'},
  {...confirmed,text:'г'.repeat(16_385)},null,
  {status:'current_verified',get text(){assert.fail('never invoke supplied getter');}},
 ])assert.equal(readArchivePilotState(200,headers,body),null);
 assert.equal(readArchivePilotState(409,headers,confirmed),null);
 assert.equal(readArchivePilotState(200,new Headers({'cache-control':'no-cache','content-type':'application/json'}),confirmed),null);
 assert.equal(readArchivePilotState(200,new Headers({'cache-control':'no-store','content-type':'text/html'}),confirmed),null);
});
test('a pending or declined check clears old amounts; older or duplicate requests cannot re-show them',()=>{
 const frames=[],r=createArchivePilotReadback(next=>frames.push(next));
 const first=r.begin();assert.equal(r.publish(first,200,headers,confirmed),true);
 assert.equal(frames.at(-1).text,confirmed.text);
 const stale=r.begin();assert.equal(frames.at(-1).text,null);
 const current=r.begin();assert.equal(r.publish(stale,200,headers,confirmed),false);
 assert.equal(frames.at(-1).state,'checking');
 assert.equal(r.hold(current),true);
 assert.deepEqual(frames.at(-1),{state:'unavailable',notice:archivePilotUnavailable,text:null});
 assert.equal(r.publish(current,200,headers,confirmed),false);
 const oldTab=r.begin();r.clear();
 assert.equal(r.publish(oldTab,200,headers,confirmed),false);
 assert.equal(frames.at(-1).text,null);
});
test('static marked pilot cannot inline any saved result, access token, arbitrary form, or original request',async()=>{
 const html=await readFile(new URL('./recognition-exact-unified-archive-browser.html',import.meta.url),'utf8');
 assert.match(html,/Синтетический пилот анализатора/u);
 assert.match(html,/Сравнить расходы/u);assert.match(html,/Проверить сохранённый результат/u);
 assert.match(html,/src="\/__test\/cashneuro\/exact-archive-pilot\/client\.js"/u);
 assert.doesNotMatch(html,/<form|<input|<textarea|chatId|globalRevision|receipt|₽|document\.cookie/u);
});
