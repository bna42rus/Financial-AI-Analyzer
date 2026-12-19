/** Test composition only. Nothing here changes database, auth or execution
 * clocks or is usable as a production Runtime option. */
import {profileCalendar as project} from '../../../packages/analyzer/src/assistant-plan.ts';
import {periodFacts} from '../../../packages/analyzer/src/next/period.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {candidateArchiveCalendarSupported,originalArchiveCalendarCase} from './recognition-public-10a-candidate-input.ts';
import type {CandidateDataset} from './recognition-public-10a-candidate-input.ts';
import {isPublicCandidateRowsWitness} from './recognition-public-10a-candidate-seed.ts';

const forbidden=():never=>{throw Error('ARCHIVE_SCOPE_DENIED');};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const actorName=/^public-10a-[a-f0-9-]{36}$/u;
const ts='2026-12-17T09:00:00.000Z'; // canonical form of the exact approved archive's timestamp
type Request=Readonly<{id:string;actor:string;generation:string;caseId:string;dataset:CandidateDataset;sourceDigest:string}>;
const used=new WeakMap<object,Set<string>>();
export function inspectArchiveCalendar(options:Readonly<{source:object;selectedScope:unknown;request:Request}>){
 const {source,selectedScope,request}=options;
 if(!candidateArchiveCalendarSupported(request.caseId)||!uuid.test(request.id)||!actorName.test(request.actor)||!uuid.test(request.generation)||
   !isPublicCandidateRowsWitness(selectedScope)||selectedScope.foreign||selectedScope.rows!==11||selectedScope.actor!==request.actor||
   selectedScope.generation!==request.generation||selectedScope.dataset!==request.dataset)return forbidden();
 const trial=originalArchiveCalendarCase(source,request.dataset,request.caseId);
 if(!trial||trial.clock!==selectedScope.sourceClock||trial.timezone!==selectedScope.timezone||
   request.sourceDigest!==recognitionDigest(trial.text))return forbidden();
 const at=new Date(trial.clock);
 if(!Number.isFinite(at.getTime())||at.toISOString()!==ts)return forbidden();
 const leases=used.get(source)??new Set<string>();
 const key=recognitionDigest([request.actor,request.generation,request.caseId,request.dataset]);
 if(leases.has(key)||leases.has(request.id)||leases.size>=24)return forbidden();
 leases.add(key);leases.add(request.id);used.set(source,leases);
 const calendar=project(at,trial.timezone);
 // The actual shared legacy period grammar receives the original utterance
 // and the frozen local day only. The period oracle is read afterwards.
 const proposals=periodFacts(trial.text,calendar.currentDate).flatMap(x=>
  x.period.from&&x.period.through?[[x.period.from,x.period.through] as const]:[]);
 const windows=[...new Map(proposals.map(p=>[p.join('/'),p])).values()];
 const basis=trial.period===null?'NO_ARCHIVED_PERIOD_ORACLE':
   windows.length===0?'NO_COMPLETE_PERIOD':
   windows.length>1?'AMBIGUOUS_PERIOD_EVIDENCE':
   windows[0]![0]===trial.period[0]&&windows[0]![1]===trial.period[1]?'MATCHED_ARCHIVED_PERIOD':'PERIOD_DIFFERENCE';
 return {caseId:request.caseId,localDay:calendar.currentDate,timezone:calendar.timezone,archiveClock:ts,
  calendarBasis:basis,distinctWindows:windows.length,period:windows.length===1?windows[0]:null,
  nativeRecognitionHttp:'NOT_RUN',authorizationAndDatabaseClock:'UNCHANGED',statementCoverage:'NOT_ATTESTED',caseGrade:'NOT_RUN'} as const;
}
