/** C06 -> C09 semantic gate for the signed loan-terms /1 completion. This
 * checks source occurrences at binding time, never claims authority from an
 * HTTP answer, frozen expected values, or a compiled plan. */
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {loanPaymentEnumerationPolicy,loanTermsGapVersion,loanTermsResolutionVersion,isIssuedRecognitionLoanTermsResolution}
 from './analyzer-recognition-loan-terms-gap.ts';
import type {RecognitionLoanTermsC10} from './analyzer-recognition-loan-terms-c10.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Atom=Coverage['claims'][number]['atom'];
type Obligation=Coverage['obligations'][number];
export type ObservedLoanTermsOrigin=Readonly<{
 parentSource:Extract<RecognitionLoanTermsC10,{kind:'complete'}>['original']['frame'];
 targetDigest:string;
 inherited:readonly Obligation[];
 paymentPolicy?:typeof loanPaymentEnumerationPolicy;
}>;
const loan=recognitionNativeCalculator('loan')!;
const keys=['loan.principal','loan.annualRate','loan.months','loan.payment'] as const;
const checks={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
 presentation:'pass',effects:'pass'} as const;

export function verifyRecognitionLoanTermsSemantic(a:Extract<RecognitionLoanTermsC10,{kind:'complete'}>,
 basis:JsonObject,nodes:readonly VerifiedRecognitionNode[],budget:RecognitionWorkBudget){
 const {result,parent,original,source}=a;
 if(result.version!==loanTermsResolutionVersion||parent.gap.version!==loanTermsGapVersion||
    !isIssuedRecognitionLoanTermsResolution(result,source,original)||
    !same(result.frame,source.frame)||!same(result.parent,original.frame)||!same(original.frame,parent.gap.frame)||
    result.targetDigest!==parent.digest||parent.digest!==recognitionDigest(parent.gap)||
    basis.clarificationProtocol!==loanTermsGapVersion||basis.clarificationTargetDigest!==parent.digest||
    basis.checkpointHead!==parent.checkpoint.head||basis.checkpointMac!==parent.checkpoint.mac||
    source.frame.basisDigest!==recognitionDigest(basis)||original.frame.basisDigest!==recognitionDigest(parent.basis))return null;
 try{
  const {obligations,inherited,payment}=result;
  const patched=new Set(obligations.filter(o=>o.atom.kind==='parameter').map(o=>o.atom.role));
  if(!same(inherited,parent.gap.obligations.filter(o=>!patched.has(o.atom.role))))return null;
  const modes=payment.kind==='explicit'?[payment.value]:payment.values;
  if(nodes.length!==modes.length)return null;
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:modes.map((mode,i)=>({
   id:nodes[i]!.id,...loan.surface,parameters:{...result.terms,'loan.payment':mode}
  }))}));
  const proofs=[];
  for(const [i,t] of semantic.tasks.entries()){
   const node=nodes[i]!,mode=modes[i],params=t.parameters as JsonObject;
   if(!mode||!same(node,{id:'loan-payment-'+mode,...loan.leaf,visible:true,proof:'true',variant:loan.variant,
    parameters:params,requestedOutputs:[recognitionResultKey]}))return null;
   // Compare the claim decoded from the Semantic path against a physical
   // reply occurrence or the exact authorized parent/policy occurrence.
   const claims:Coverage['claims'][number][]=[],origins:Coverage['origins'][number][]=[];
   const witnessed=new Set<string>();
   for(const [rows,kind] of [[obligations,'reply'],[inherited,'parent']] as const){
    for(const o of rows){
     budget.tick();
     const {atom}=o;
     const key=atom.path.at(-1);
     if(typeof key!=='string')return null;
     let value:JsonValue|undefined;
     if(atom.kind==='intent'||atom.kind==='subject'||atom.kind==='operation'){
      if(kind!=='parent'||atom.path.length!==1||!['action','subject','operation'].includes(key))return null;
      value=t[key];
      witnessed.add(key);
     }else{
      if(atom.path.length!==2||atom.path[0]!=='parameters'||!keys.some(k=>k===key)||
          (atom.kind==='parameter'?atom.role!==key:
           atom.kind!=='condition'||kind!=='reply'||atom.role!=='explicit_slot_replacement'||
           !Object.hasOwn(parent.gap.draft.parameters as JsonObject,key)))return null;
      value=params[key];
      if(atom.kind==='parameter')witnessed.add(key);
     }
     if(value===undefined)return null;
     const claim:Atom={...atom,normalized:value};
     claims.push(kind==='reply'?{occurrence:o.id,atom:claim,sourceObligations:[o.id]}:{occurrence:o.id,atom:claim});
     if(kind==='parent')origins.push({occurrence:o.id,kind:'authorized_context',atom});
    }
   }
   if(payment.kind==='registered_policy'){
    if(payment.policy!==loanPaymentEnumerationPolicy||witnessed.has('loan.payment'))return null;
    const atom:Atom={branch:'calculator',owner:'loan',kind:'parameter',path:['parameters','loan.payment'],
      role:'loan.payment',normalized:mode,unit:null,polarity:'positive',scope:'hypothetical'};
    claims.push({occurrence:loanPaymentEnumerationPolicy,atom:{...atom,normalized:params['loan.payment']!}});
    origins.push({occurrence:loanPaymentEnumerationPolicy,kind:'registered_policy',atom});
    witnessed.add('loan.payment');
   }
   if(!['action','subject','operation',...keys].every(k=>witnessed.has(k))||
      compareRecognitionCoverage({original:source.evidence.text,obligations,claims,origins,issues:[],hard:checks,
       grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
   const loanTermsOrigin:ObservedLoanTermsOrigin={parentSource:original.frame,targetDigest:parent.digest,inherited,
    ...(payment.kind==='registered_policy'?{paymentPolicy:payment.policy}:{})};
   proofs.push({expectedTask:t,obligations,node,loanTermsOrigin});
  }
  if(!isIssuedRecognitionLoanTermsResolution(result,source,original))return null;
  return freezeRecognitionValue({semantic,proofs});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
