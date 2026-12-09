import assert from 'node:assert/strict';
import {test} from 'node:test';
import {admitStrongPilot,strongPilotCatalogInspector,strongPilotUnderstanding,previousStrongPilotUnderstanding} from '../src/analyzer-next-strong-pilot.ts';
import {createPilotSuite,screenReadPeriodMatches,screenReadReferenceMatches} from '../src/analyzer-next-pilot-suite.ts';
import type {PairedScreenCase} from '../src/analyzer-next-pilot-suite.ts';
import {candidates,checkedTransportDiagnostic,deepSeekStrongPilotProfile as profile} from '../src/benchmark-transport.ts';
import {nextCallFingerprint,nextModelCall} from '../src/analyzer-next-model-call.ts';
import {registeredCalculatorContract,registeredGraphContract} from '../src/analyzer-next-capability-contract.ts';
import {nextUnderstandingCall,previousNextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {compactUnderstandingWireSchema} from '../src/assistant-transport.ts';
import type {AssistantJournal} from '../src/assistant-workflow.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {PrototypeSession,workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import {catalog,id,rows,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {scriptedAdditionalReplies} from '../../../packages/analyzer/test/fixtures/next-additional-replies.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {tokenCost} from '../../../packages/analyzer/src/cost.ts';

const credentials={apiKey:'synthetic-strong-testing-key'};
const contextLength={context_length:profile.contextTokens,max_model_len:profile.contextTokens};
const date='2026-11-25';
const suite=createPilotSuite('strong-connect',catalog);
const scenario=suite.cases[0]!;
const metadata=()=>Response.json({data:[{id:profile.model,...contextLength}]});

test('strong synthetic probe reserves its own tariff, sends original context and replays without another POST',async()=>{
  const fakeIntent={relevance:'financial',intent:{
    version:'cashneuro-intent-prototype/1',action:'read',binding:{mode:'new'},
    parameters:{metric:'expenses',grouping:'category',comparison:'none',
      conditions:[{field:'period',op:'set',expression:'за октябрь 2025'}],options:{}},
    presentation:{format:'auto',detail:'normal'},
  }};
  let gets=0,posts=0,reservations=0,settlements=0,recorded=0;
  const {model}=await admitStrongPilot(credentials,async (url,init)=>{
    if(String(url).endsWith('/v1/models')){
      gets++;
      assert.equal(init?.method,'GET');
      return metadata();
    }
    posts++;
    assert.equal(String(url),'https://foundation-models.api.cloud.ru/v1/chat/completions');
    assert.equal(reservations,1);
    assert.equal(recorded,1);
    const wire=JSON.parse(String(init?.body));
    assert.equal(wire.model,profile.model);
    assert.equal(wire.max_completion_tokens,profile.outputTokens);
    assert.deepEqual(wire.response_format,{type:'json_object'});
    const input=JSON.parse(wire.messages[1].content);
    assert.equal(input.question,scenario.question);
    assert.ok(input.context);
    assert.ok(!('candidate' in input)&&!('expected' in input)&&!('effect' in input));
    return Response.json({model:profile.model,usage:{prompt_tokens:120,completion_tokens:80,total_tokens:200,
      completion_tokens_details:{reasoning_tokens:20}},choices:[
        {finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(fakeIntent)}},
      ]});
  });
  const session=new PrototypeSession(scope);
  const input={version:workflowPrototypeVersion,question:scenario.question,date,context:taskProjection(session.snapshot()),
    candidate:'previous answer',expected:'oracle',effect:'private compiled effect'} as const;
  const call=strongPilotUnderstanding(input);
  const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},
    async persist(){recorded++;},
    async reserve(index,bound){
      reservations++;
      assert.equal(index,0);
      assert.equal(tokenCost(profile.price,bound.inputTokens,bound.outputTokens),16490496000n);
    },
    async settle(index,usage){
      settlements++;
      assert.equal(index,0);
      assert.deepEqual(usage,{modelVersion:profile.model,inputTokens:120,outputTokens:80});
      assert.equal(tokenCost(profile.price,120,80),80520000n);
    },
  };
  const env={scope,requestId:id(10045),question:scenario.question,date,global:suite.global(scenario),
    dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog};
  const result=await session.run(env,{async understand(){return (await nextModelCall(model,journal,call)).value;}},{
    current:()=>env,async authorize(){},
    async review(_input,reply,compiled){return !!reply.intent&&suite.preparationMatches(scenario,compiled?.preparation??null,reply);},
    tools:{async guard(){},async read(query){
      return calculateWidget(parseWidget({id:scope.chatId,name:'Синтетическая выборка',
        metrics:[query.metric],grouping:query.grouping,filter:query.filter,chart:'table'}),rows,catalog,{},new Date(date+'T12:00:00Z'),'Europe/Moscow',true);
    }},
  });
  assert.equal(suite.outcomeMatches(scenario,result),true);
  assert.equal((await nextModelCall(model,journal,call,0,'replay_only')).replayed,true);
  assert.deepEqual([gets,posts,reservations,settlements],[1,1,1,1]);
});

test('strong admission fails closed on a different catalog model or incompatible limits',async()=>{
  for(const entry of [{id:'deepseek-ai/DeepSeek-V4.1-Flash-1017',...contextLength},
    {id:profile.model,...contextLength,max_output_tokens:2048}]){
    let calls=0;
    await assert.rejects(admitStrongPilot(credentials,async (url,init)=>{
      calls++;
      assert.match(String(url),/\/v1\/models$/);
      assert.equal(init?.method,'GET');
      return Response.json({data:[entry]});
    }),/TASK_TRIAL_CATALOG_INVALID|STRONG_CATALOG_LIMITS_CHANGED/);
    assert.equal(calls,1);
  }
});

test('model prompts distinguish inherited read options and retain the original fingerprint for saved calls',()=>{
  const input:ProviderInput={version:workflowPrototypeVersion,question:'А за сентябрь?',date,context:taskProjection(new PrototypeSession(scope).snapshot())};
  const reply=(options:unknown)=>({relevance:'financial',intent:{
    version:'cashneuro-intent-prototype/1',action:'read',binding:{mode:'continue',conditions:'pin'},
    parameters:{metric:null,grouping:null,comparison:null,conditions:[{field:'period',op:'set',expression:'за сентябрь'}],options},
    presentation:{format:'auto',detail:'normal'},
  }});
  const guidance='В read наследование через null только для metric, grouping и comparison. options — объект явно запрошенных изменений, иначе {}.';
  for(const build of [nextUnderstandingCall,strongPilotUnderstanding]){
    const fresh=build(input);
    assert.ok(fresh.prompt.includes(guidance));
    assert.ok(!fresh.prompt.includes('Null оставляет прежнее значение.'));
    assert.match(fresh.prompt,/возврат к другой задаче — reference с её handle и conditions=pin/);
    assert.match(fresh.prompt,/сравнения двух сохранённых отчётов используй compare с их handles из context, criterion=value/);
    assert.match(fresh.prompt,/наибольшего роста objective=max/);
    for(const options of [{},{statistic:'mean'},{clock:null}]){
      assert.doesNotThrow(()=>assertClosedSchema(reply(options),fresh.schema));
      assert.doesNotThrow(()=>parseIntent(reply(options).intent));
    }
    for(const options of [null,[],false,'{}',{unknownOption:true}]){
      assert.throws(()=>assertClosedSchema(reply(options),fresh.schema));
      assert.throws(()=>parseIntent(reply(options).intent),/INTENT_PROTOTYPE_INVALID/);
    }
    const preProjection=build===nextUnderstandingCall?previousNextUnderstandingCall(input):previousStrongPilotUnderstanding(input);
    const prior=registeredGraphContract(registeredCalculatorContract(preProjection,input),input);
    assert.deepEqual(build(input,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(prior)}),prior);
    const previous={...prior,prompt:prior.prompt.split('\nВнешний объект')[0]!
      .replace('текущая задача — continue/pin, обновлённые условия экрана — continue/merge_ui, возврат к другой задаче — reference с её handle и conditions=pin.',
        'прежняя выборка — continue/pin, обновлённые условия экрана — continue/merge_ui.')
      .replace('Для двух периодов, явно заданных в вопросе, — read/custom; в options.comparisonPeriod укажи обе границы базы.',
        'Для двух периодов — read/custom; в options.comparisonPeriod укажи обе границы базы.')
      .replace('Для сравнения двух сохранённых отчётов используй compare с их handles из context, criterion=value. Для наибольшего роста objective=max. Сервер определяет порядок периодов. Для read/custom передай точную цитату выбранного периода и границы базы.',
        'Сравнение двух периодов — action=read, а не compare (compare только для сохранённых сценариев). Передай точную цитату выбранного периода и границы базы.')};
    for(const archived of [previous,{...previous,prompt:previous.prompt.replace(guidance,'Null оставляет прежнее значение.')}]){
      const fingerprint=nextCallFingerprint(archived);
      for(const state of ['sent','received','unknown'] as const){
        const saved={phase:'understand' as const,state,fingerprint};
        assert.deepEqual(build(input,saved),archived);
        assert.notEqual(nextCallFingerprint(build({...input,question:'А за август?'},saved)),fingerprint);
      }
    }
  }
});

test('a provider length finish records billed usage and the safe reason without retrying',async()=>{
  const usage={modelVersion:profile.model,inputTokens:10590,outputTokens:profile.outputTokens};
  let posts=0,settlements=0;
  const {model}=await admitStrongPilot(credentials,async(url)=>{
    if(String(url).endsWith('/models'))return metadata();
    posts++;
    return Response.json({model:profile.model,usage:{prompt_tokens:usage.inputTokens,completion_tokens:usage.outputTokens,
      total_tokens:usage.inputTokens+usage.outputTokens},choices:[{finish_reason:'length',message:{role:'assistant',content:'private incomplete output'}}]});
  });
  const call=strongPilotUnderstanding({version:workflowPrototypeVersion,question:scenario.question,date,context:taskProjection(new PrototypeSession(scope).snapshot())});
  const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},async reserve(){},
    async settle(_index,settled){settlements++;assert.deepEqual(settled,usage);}};
  await assert.rejects(nextModelCall(model,journal,call),/ASSISTANT_MODEL_ERROR/);
  const saved=journal.receipt.calls[0]!;
  assert.equal(saved.state,'failed');
  assert.equal(saved.transport?.finishReason,'length');
  assert.deepEqual(checkedTransportDiagnostic(saved.transport),saved.transport);
  assert.throws(()=>checkedTransportDiagnostic({...saved.transport,finishReason:'private incomplete output'}));
  assert.doesNotMatch(JSON.stringify(saved),/private incomplete output/);
  await assert.rejects(nextModelCall(model,journal,call),/ASSISTANT_RESPONSE_INVALID/);
  assert.deepEqual([posts,settlements],[1,1]);
});


const resetConnection=()=>new TypeError('fetch failed',{
  cause:Object.assign(new Error('synthetic socket reset'),{code:'ECONNRESET'}),
});

test('both Staging admissions share one successful GET after a socket reset',async()=>{
  const failures:unknown[]=[];
  const inspect=strongPilotCatalogInspector(failure=>failures.push(failure));
  let gets=0;
  const fetcher:typeof fetch=async(url,init)=>{
    assert.equal(url,'https://foundation-models.api.cloud.ru/v1/models');
    assert.equal(init?.method,'GET');
    assert.equal(init?.body,undefined);
    assert.ok(init?.signal);
    assert.equal(init?.redirect,'error');
    if(++gets===1)throw resetConnection();
    return Response.json({data:[
      {id:candidates['cloud-oss'].model,context_length:candidates['cloud-oss'].contextTokens},
      {id:profile.model,...contextLength},
    ]});
  };
  const ordinary=await inspect(credentials,fetcher);
  const strong=await admitStrongPilot(credentials,fetcher,inspect);
  assert.equal(ordinary.model,candidates['cloud-oss'].model);
  assert.equal(strong.model.bound.modelVersion,profile.model);
  assert.deepEqual([ordinary.catalogHttpCalls,strong.metadata.catalogHttpCalls,gets],[2,2,2]);
  assert.deepEqual(failures,[{attempt:1,networkCode:'ECONNRESET',retrying:true}]);
  await assert.rejects(inspect({apiKey:'other-synthetic-test-key'},fetcher),/STRONG_CATALOG_IDENTITY_CHANGED/);
  assert.equal(gets,2);
});

test('catalog transport retries are bounded, and HTTP authorization errors stop immediately',async()=>{
  for(const mode of ['reset','forbidden']){
    const failures:unknown[]=[];
    const inspect=strongPilotCatalogInspector(failure=>failures.push(failure));
    let gets=0;
    await assert.rejects(inspect(credentials,async(url,init)=>{
      gets++;
      assert.match(String(url),/\/v1\/models$/);
      assert.equal(init?.method,'GET');
      if(mode==='reset')throw resetConnection();
      return new Response('forbidden',{status:403});
    }),mode==='reset'?/TASK_TRIAL_CATALOG_UNAVAILABLE/:/TASK_TRIAL_CATALOG_HTTP_403/);
    assert.equal(gets,mode==='reset'?3:1);
    assert.deepEqual(failures,mode==='reset'?[1,2,3].map(attempt=>({
      attempt,networkCode:'ECONNRESET',retrying:attempt<3,
    })):[]);
  }
});

test('screening pairs the same eight cases into two batches and isolates the model histories',()=>{
  const questions=new Set<string>();
  for(const batch of [1,2]){
    const screen=createPilotSuite('strong-screen',catalog,undefined,false,batch);
    if(screen.name!=='strong-screen')throw Error('paired suite expected');
    const cases=screen.cases as PairedScreenCase[];
    assert.equal(cases.length,8);
    for(let i=0;i<cases.length;i+=2){
      const baseline=cases[i]!,strong=cases[i+1]!;
      assert.equal(baseline.screenRole,'baseline');
      assert.equal(strong.screenRole,'strong');
      assert.equal(strong.id,baseline.id);
      assert.equal(strong.question,baseline.question);
      assert.deepEqual(strong.expected,baseline.expected);
      assert.deepEqual(strong.ui,baseline.ui);
      assert.equal(strong.screenChain,baseline.screenChain);
      assert.notEqual(strong.chain,baseline.chain);
      assert.ok(!questions.has(strong.question));
      questions.add(strong.question);
    }
  }
  assert.equal(questions.size,8);
  assert.throws(()=>createPilotSuite('strong-screen',catalog,undefined,false,11),/STRONG_SCREEN_BATCH_INVALID/);
});

test('comparison screen gives both models independent histories and rejects an incorrect scope',async()=>{
  const screen=createPilotSuite('strong-screen',catalog,undefined,false,10);
  const cases=screen.cases as PairedScreenCase[];
  assert.equal(screen.limitRub,'40');
  assert.deepEqual(cases.map(item=>item.screenRole),['baseline','strong','baseline','strong']);
  assert.equal(new Set(cases.map(item=>item.chain)).size,4);
  assert.equal(new Set(cases.map(item=>item.question)).size,1);
  assert.deepEqual(cases[0]!.prerequisites,cases[1]!.prerequisites);
  assert.deepEqual(cases[2]!.prerequisites,cases[3]!.prerequisites);
  const compared={relevance:'financial',intent:scriptedAdditionalReplies['months-growth']};
  const ambiguous={relevance:'ambiguous',intent:null};
  let turn=12000;
  for(const item of [cases[0]!,cases[2]!])for(const reply of [compared,ambiguous]){
    const session=new PrototypeSession(scope);
    for(const entry of [...item.prerequisites!,item]){
      const env={scope,requestId:id(turn++),question:entry.question,date,global:screen.global(entry),
        dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog};
      const result=await session.run(env,{async understand(){
        return entry===item?reply:{relevance:'financial',intent:scriptedAdditionalReplies[entry.id]};
      }},{current:()=>env,async authorize(){},async review(_input,plan,compiled){
        return screen.preparationMatches(entry,compiled?.preparation??null,plan);
      },tools:{async guard(){},async read(query){
        return calculateWidget(parseWidget({id:scope.chatId,name:'Синтетическое сравнение',metrics:[query.metric],
          grouping:query.grouping,filter:query.filter,comparison:query.comparison==='custom'?
            {kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},chart:'table',topN:50}),
          rows,catalog,{},new Date(date+'T12:00:00Z'),'Europe/Moscow',true);
      }}});
      const matches=entry!==item||(item.expected.kind==='ambiguous'?reply===ambiguous:reply===compared);
      assert.equal(screen.outcomeMatches(entry,result),matches,entry.id+' '+JSON.stringify(result));
      if(entry===item&&item.expected.kind==='ambiguous'&&reply===compared){
        assert.equal(result.status,'ambiguous');
        assert.equal('code' in result&&result.code,'TASK_COMPARISON_SCOPE_MISMATCH');
      }
    }
  }
});

test('baseline and report-reference screens reconstruct synthetic histories and check their results',async()=>{
  const baseline=createPilotSuite('strong-screen',catalog,undefined,false,4);
  const references=createPilotSuite('strong-screen',catalog,undefined,false,8);
  const reordered=createPilotSuite('strong-screen',catalog,undefined,false,9);
  assert.equal(baseline.limitRub,'6');
  assert.equal(references.limitRub,'5');
  const cases=baseline.cases as PairedScreenCase[];
  const referenceCases=references.cases as PairedScreenCase[];
  const reorderedCases=reordered.cases as PairedScreenCase[];
  assert.deepEqual(cases.map(item=>item.id),['months-growth','months-explicit-base','filters-clear-money',
    'loan-tied-comparison','mixed-back-to-read','mixed-back-to-loan']);
  assert.deepEqual(referenceCases.map(item=>item.id),['mixed-back-to-read','mixed-back-to-grouped-report']);
  assert.deepEqual(reorderedCases.map(item=>item.readReference),['t1','t2']);
  assert.equal(reordered.limitRub,'5');
  assert.equal(new Set(cases.map(item=>item.chain)).size,6);
  let turn=11000;
  for(const item of [...cases,...referenceCases,reorderedCases[1]!]){
    const screen=item.readReference?references:baseline;
    assert.equal(item.screenRole,'baseline');
    assert.ok(item.prerequisites?.length);
    const session=new PrototypeSession(scope);
    for(const entry of [...item.prerequisites!,item]){
      const env={scope,requestId:id(turn++),question:entry.question,date,global:screen.global(entry),
        dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog};
      const result=await session.run(env,{async understand(input){
        assert.deepEqual(Object.keys(input).sort(),['context','date','question','version']);
        const fixture=scriptedAdditionalReplies[entry===item&&item.readReference?'mixed-back-to-read':entry.id];
        const reply={relevance:'financial',intent:fixture};
        if(item.readReference&&entry===item){
          const intent=parseIntent(fixture);
          if(intent.action!=='read')throw Error('read expected');
          const withPeriod=(expression:string)=>({...intent,binding:{mode:'reference',handle:item.readReference,conditions:'pin'},
            parameters:{...intent.parameters,conditions:[{field:'period',op:'set',expression}]}});
          reply.intent=withPeriod(item.readPeriodSource!);
          const call=nextUnderstandingCall(input);
          assert.doesNotThrow(()=>assertClosedSchema(reply,call.schema));
          assert.deepEqual(call.input,{...input,context:{...input.context,active:null,tasks:input.context.tasks.filter(task=>task.kind==='read')}});
          assert.doesNotThrow(()=>assertClosedSchema({relevance:'ambiguous',intent:null},call.schema));
          const wire=JSON.stringify(compactUnderstandingWireSchema(call.schema));
          assert.ok(!wire.includes('"new"')&&!wire.includes('"continue"')&&!wire.includes('"calculate"'));
          const general=nextUnderstandingCall({...input,question:'Покажи отчёт по тратам за сентябрь.'});
          const wireBytes=(c:typeof call)=>Buffer.byteLength(c.prompt+JSON.stringify(c.input)+JSON.stringify(compactUnderstandingWireSchema(c.schema)));
          assert.ok(wireBytes(call)<wireBytes(general)/4);
          const withBinding=(binding:unknown)=>({...reply,intent:{...withPeriod(item.readPeriodSource!),binding}});
          const continued=withBinding({mode:'continue',conditions:'pin'});
          const newReport=withBinding({mode:'new'});
          const wrongReport=withBinding({mode:'reference',handle:item.readReference==='t1'?'t2':'t1',conditions:'pin'});
          assert.throws(()=>assertClosedSchema(continued,call.schema));
          assert.throws(()=>assertClosedSchema(newReport,call.schema));
          assert.equal(screenReadReferenceMatches(item,continued),false);
          assert.equal(screenReadReferenceMatches(item,wrongReport),false);
          assert.equal(screenReadReferenceMatches(item,reply),true);
          assert.equal(screenReadPeriodMatches(item,reply),true);
          const inventedYear={...reply,intent:withPeriod('2026-09-01 – 2026-09-30')};
          assert.throws(()=>assertClosedSchema(inventedYear,call.schema));
          assert.equal(screenReadPeriodMatches(item,inventedYear),false);
          const liveReport={...input,context:{...input.context,active:'t1'}};
          assert.doesNotThrow(()=>assertClosedSchema(continued,nextUnderstandingCall(liveReport).schema));
          for(const question of ['Покажи отчёт по тратам за сентябрь.','Верни прошлую сводку и отдельно покажи траты за сентябрь.']){
            assert.doesNotThrow(()=>assertClosedSchema(newReport,nextUnderstandingCall({...input,question}).schema));
          }
          for(const question of ['Повтори прежнюю сводку за март 2024.','Покажи предыдущий отчёт за март 2024.']){
            const explicitYear=nextUnderstandingCall({...input,question});
            assert.throws(()=>assertClosedSchema(newReport,explicitYear.schema));
            assert.doesNotThrow(()=>assertClosedSchema({...reply,intent:withPeriod('за март 2024')},explicitYear.schema));
          }
          const loanHandle=input.context.active;
          assert.throws(()=>assertClosedSchema(withBinding({mode:'reference',handle:loanHandle,conditions:'pin'}),call.schema));
          if(item.prerequisites!.length>2)assert.doesNotThrow(()=>assertClosedSchema(wrongReport,call.schema));
        }
        return reply;
      }},{current:()=>env,async authorize(){},async review(_input,reply,compiled){
        return screen.preparationMatches(entry,compiled?.preparation??null,reply);
      },tools:{async guard(){},async read(query){
        return calculateWidget(parseWidget({id:scope.chatId,name:'Синтетическая выборка',metrics:[query.metric],
          grouping:query.grouping,filter:query.filter,comparison:query.comparison==='custom'?
            {kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},chart:'table',topN:50}),
          rows,catalog,{},new Date(date+'T12:00:00Z'),'Europe/Moscow',true);
      }}});
      assert.equal(screen.outcomeMatches(entry,result),true,entry.id+' '+JSON.stringify(result));
    }
  }
});

test('follow-up screen sends only two strong turns with separate synthetic setup',()=>{
  const screen=createPilotSuite('strong-screen',catalog,undefined,false,3);
  assert.equal(screen.limitRub,'34');
  const cases=screen.cases as PairedScreenCase[];
  assert.deepEqual(cases.map(item=>[item.id,item.screenRole,item.setup?.id,item.chain]),[
    ['months-short','strong','months-start','strong:months'],
    ['filters-month','strong','filters-start','strong:filters'],
  ]);
});

test('focused retests use fresh receipts and the same setup and oracle for the two baseline failures',()=>{
  const baseline=createPilotSuite('strong-screen',catalog,undefined,false,4);
  for(const [batch,role,limit] of [[5,'strong','34'],[6,'baseline','5']] as const){
    const retest=createPilotSuite('strong-screen',catalog,undefined,false,batch);
    assert.equal(retest.limitRub,limit);
    assert.notEqual(retest.version,baseline.version);
    const cases=retest.cases as PairedScreenCase[];
    assert.deepEqual(cases.map(item=>item.id),['months-growth','mixed-back-to-read']);
    for(const item of cases){
      const original=(baseline.cases as PairedScreenCase[]).find(entry=>entry.id===item.id)!;
      assert.equal(item.screenRole,role);
      assert.equal(item.question,original.question);
      assert.deepEqual(item.prerequisites,original.prerequisites);
      assert.deepEqual(item.expected,original.expected);
    }
  }
});
