import {customerCostShadowMonthVersion,proveCustomerCostShadowMonth} from './recognition-customer-cost-shadow.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costPolicy } from '../src/analyzer-cost.ts';
const policy={projectId:'staging/finance/trial-20261014',projectPeriodStart:'2026-10-14T00:00:00Z',projectPeriodEnd:'2026-11-14T00:00:00Z',projectLimitRub:'1000',price:{version:'yandex-20261014',currency:'RUB',inputRubPerMillion:'800',outputRubPerMillion:'800'}};
test('cost configuration pins a versioned RUB tariff and explicit bounded project window',()=>{
  assert.deepEqual(costPolicy(policy),policy);
  for(const change of [{projectLimitRub:'1001'},{projectLimitRub:1000},{projectLimitRub:'0'},{projectPeriodEnd:policy.projectPeriodStart},{projectPeriodStart:'not-a-date'},{projectId:'secret\ntext'},{price:{...policy.price,currency:'USD'}},{arbitrary:'field'}])assert.throws(()=>costPolicy({...policy,...change}));
});
test('invalid calendar dates and normalized overflow timestamps cannot define a project window',()=>{
  for(const projectPeriodStart of ['2026-02-30T00:00:00Z','2026-10-14T24:00:00Z','2026-10-14T00:60:00Z'])assert.throws(()=>costPolicy({...policy,projectPeriodStart}));
});


test('shadow cost month requires explicit compatible named-zone boundaries, including a DST offset change',()=>{
 const utc={version:customerCostShadowMonthVersion,month:'2026-02',timezone:'UTC',
  startInclusive:'2026-02-01T00:00:00.000Z',endExclusive:'2026-03-01T00:00:00.000Z'};
 const pinned=proveCustomerCostShadowMonth(utc);
 assert.deepEqual(pinned,{window:utc,civilStart:'2026-02-01',civilEnd:'2026-03-01'});
 assert.ok(Object.isFrozen(pinned?.window));
 assert.ok(proveCustomerCostShadowMonth({...utc,month:'2026-03',timezone:'America/New_York',
  startInclusive:'2026-03-01T05:00:00.000Z',endExclusive:'2026-04-01T04:00:00.000Z'}));
 for(const bad of [
  {...utc,timezone:undefined},{...utc,timezone:'+03:00'},{...utc,timezone:'Not/AZone'},{...utc,timezone:'Europe/Moscow'},
  {...utc,month:'2026-13'},{...utc,endExclusive:'2026-02-28T00:00:00.000Z'},
  {...utc,endExclusive:'2026-03-01T00:00:00.001Z'},{...utc,startInclusive:'2026-01-31T23:59:59.999Z'},
  {...utc,scope:'report-current-unverified'}, {...utc,version:'unversioned'},
  // Neither occurrence of a folded midnight is a unique month edge.
  {...utc,month:'2026-11',timezone:'America/Havana',startInclusive:'2026-11-01T04:00:00.000Z',endExclusive:'2026-12-01T05:00:00.000Z'},
  {...utc,month:'2026-11',timezone:'America/Havana',startInclusive:'2026-11-01T05:00:00.000Z',endExclusive:'2026-12-01T05:00:00.000Z'},
 ])assert.equal(proveCustomerCostShadowMonth(bad),null,JSON.stringify(bad));
});
