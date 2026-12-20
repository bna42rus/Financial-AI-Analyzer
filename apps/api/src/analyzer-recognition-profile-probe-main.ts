import {assistantRuntimeManifest} from './analyzer-assistant-manifest.ts';
import {recognitionProfileChallenge,profileProbeBody,recognitionProfileClaimForm,inspectRecognitionProfileClaims} from './analyzer-recognition-profile-probe.ts';
import {supportedGlossaryProbe,supportedLedgerStyleProbe} from './analyzer-recognition-probe-retention.ts';
import {recognitionWire} from './analyzer-recognition-wire.ts';
// CLI only; never load application configuration, credentials or user data.
try{
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--check-stdin'&&!args.length){
  const chunks:Buffer[]=[];let size=0;
  for await(const part of process.stdin){const b=Buffer.from(part);size+=b.length;if(size>32768)throw Error();chunks.push(b);}
  const claims=JSON.parse(Buffer.concat(chunks).toString('utf8')),m=await assistantRuntimeManifest();
  const review=await inspectRecognitionProfileClaims(claims,m.sourceSha256);
  console.log(JSON.stringify(review,null,2));
  if(review.claimsComparison!=='MATCHED_TWO_SAMPLES')process.exitCode=2;
 }else{
  if(!['--manifest','--template','--supported-glossary','--supported-ledger-style','--body=narrow','--body=broad'].includes(mode??'')||args.length>2)throw Error();
  const limit=args[0]===undefined?recognitionWire.bytePolicy.semanticMaxRequestBytes:
   (/^[1-9][0-9]{0,9}$/u.test(args[0])?Number(args[0]):NaN);
  if(args[1]!==undefined&&args[1]!=='--registry-compact')throw Error();
  if(mode==='--supported-glossary'||mode==='--supported-ledger-style'){
   const r=(mode==='--supported-glossary'?supportedGlossaryProbe:supportedLedgerStyleProbe)(limit,!!args[1]);console.log(JSON.stringify(r,null,2));
   if(r.status==='request_bytes_limit')process.exitCode=2;}
  else if(mode==='--manifest'||mode==='--template'){const render=mode==='--manifest'?recognitionProfileChallenge:recognitionProfileClaimForm;
   console.log(JSON.stringify(render((await assistantRuntimeManifest()).sourceSha256,limit,!!args[1]),null,2));}
  else{const r=profileProbeBody(mode==='--body=narrow'?'narrow':'broad',limit,!!args[1]);
   if(r.status!=='encoded')throw Error();
   process.stdout.write(r.body); // No newline: the operator must count exactly these bytes.
  }
 }
}catch{console.error(JSON.stringify({status:'INVALID_OR_UNAVAILABLE',admission:'BLOCKED',paidCalls:0}));process.exitCode=2;}
