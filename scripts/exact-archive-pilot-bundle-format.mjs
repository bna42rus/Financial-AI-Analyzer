/** Strict metadata/content agreement for the D63 offline copy only.
 * An accepted manifest is not a trusted checkout, executable grant, owner/
 * session/database/source attestation, operator approval, or release permit. */
import {createHash} from 'node:crypto';

export const exactArchivePilotBundleVersion='cashneuro-exact-archive-pilot-bundle/1';
export const exactArchivePilotBundlePurpose='LOCAL_SYNTHETIC_ONLY_CHECKOUT_REQUIRED';
export const exactArchivePilotBundleManifestPath='pilot/manifest.json';
export const exactArchivePilotBundleTarget=Object.freeze({
 revision:'5e35afed8a03982897c0da0c0678ae5eb82c1d19',
 tree:'88b8820150e344c7d30b4aee00d8fa3236ea1925',
 assistantSourceSha256:'50c16a05159d1f1441b3bab1ecb7ecdc32c3bc4e8544f10451a742646a164591',
});
export const exactArchivePilotBundleEntry=Object.freeze({
 path:'apps/api/test/recognition-exact-unified-archive-listener.ts',
 sha256:'e9b6e95b08a740c74603f630fd2140666aa2c8cb8a9e6c11e2b16985ffee5ea6',
});
export const exactArchivePilotBundleFiles=Object.freeze([
 'pilot/README.md','pilot/launch.mjs','pilot/ui.html','pilot/ui.mjs','pilot/format.mjs',
]);
const exactD63Assets=Object.freeze({
 'pilot/ui.html':Object.freeze({sha256:'d349956313622d08f94cc41c88c55ccdb62097115d41f9b6687cec2f501c5ae3',bytes:1135}),
 'pilot/ui.mjs':Object.freeze({sha256:'a43ff1f6eb1c6658527611ad9711038680c848c8c6ab569818f7452513296a41',bytes:5499}),
});
const rootKeys=['version','purpose','target','entry','payload','modelCalls','paidCalls','releaseAdmission'];
const partKeys=['path','sha256','bytes'];
const manifestMax=16_384,maxPartBytes=65_536;
const digest=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]+$/u.test(x);
const reject=()=>{throw new TypeError('EXACT_ARCHIVE_PILOT_BUNDLE_MANIFEST_DENIED');};
const hasData=(ob,key)=>{
 const d=Object.getOwnPropertyDescriptor(ob,key);
 return !!d?.enumerable&&Object.hasOwn(d,'value');
};
const closed=(ob,keys)=>!!ob&&typeof ob==='object'&&Object.getPrototypeOf(ob)===Object.prototype&&
 Reflect.ownKeys(ob).length===keys.length&&keys.every(k=>hasData(ob,k));
const canonicalJson=parsed=>JSON.stringify(parsed,null,2)+'\n';

function manifestObject(raw) {
 if(!closed(raw,rootKeys)||raw.version!==exactArchivePilotBundleVersion||raw.purpose!==exactArchivePilotBundlePurpose||
  raw.releaseAdmission!=='BLOCKED'||!Object.is(raw.modelCalls,0)||!Object.is(raw.paidCalls,0)||
  !closed(raw.target,Object.keys(exactArchivePilotBundleTarget))||
  Object.entries(exactArchivePilotBundleTarget).some(([k,v])=>raw.target[k]!==v)||
  !closed(raw.entry,Object.keys(exactArchivePilotBundleEntry))||
  Object.entries(exactArchivePilotBundleEntry).some(([k,v])=>raw.entry[k]!==v))return reject();
 const received=raw.payload;
 if(!Array.isArray(received)||Object.getPrototypeOf(received)!==Array.prototype||
  received.length!==exactArchivePilotBundleFiles.length||Reflect.ownKeys(received).length!==received.length+1||
  !exactArchivePilotBundleFiles.every((_x,i)=>hasData(received,String(i))))return reject();
 const payload=exactArchivePilotBundleFiles.map((path,i)=>{
  const part=received[i],pin=exactD63Assets[path];
  if(!closed(part,partKeys)||part.path!==path||!digest(part.sha256)||
   !Number.isSafeInteger(part.bytes)||part.bytes<1||part.bytes>maxPartBytes||
   pin&&(part.bytes!==pin.bytes||part.sha256!==pin.sha256))return reject();
  return Object.freeze({path,sha256:part.sha256,bytes:part.bytes});
 });
 return Object.freeze({version:exactArchivePilotBundleVersion,purpose:exactArchivePilotBundlePurpose,
  target:exactArchivePilotBundleTarget,entry:exactArchivePilotBundleEntry,payload:Object.freeze(payload),
  modelCalls:0,paidCalls:0,releaseAdmission:'BLOCKED'});
}

/** In-memory object for constructing the package, or canonical JSON bytes
 * decoded as text when opening it. The canonical form rejects duplicate
 * keys and prevents hiding extra material in a read-before-parse rewrite. */
export function parseExactArchivePilotBundleManifest(raw) {
 if(typeof raw!=='string')return manifestObject(raw);
 if(!raw.length||Buffer.byteLength(raw)>manifestMax)return reject();
 let data;
 try{data=JSON.parse(raw);}catch{return reject();}
 const parsed=manifestObject(data);
 return raw===canonicalJson(parsed)?parsed:reject();
}

export function serializeExactArchivePilotBundleManifest(raw) {
 return canonicalJson(parseExactArchivePilotBundleManifest(raw));
}

/** The map contains only the five payload files; pass manifest metadata
 * separately. A ZIP reader must enforce unique members before building the
 * map. Unknown helpers mirrored into metadata are not permitted. This checks
 * integrity only, and never executes any supplied bytes. */
export function verifyExactArchivePilotBundlePayload(rawManifest,files) {
 const manifest=parseExactArchivePilotBundleManifest(rawManifest);
 if(!(files instanceof Map)||Object.getPrototypeOf(files)!==Map.prototype||Reflect.ownKeys(files).length||
  files.size!==exactArchivePilotBundleFiles.length)throw TypeError('EXACT_ARCHIVE_PILOT_BUNDLE_PAYLOAD_DENIED');
 for(const {path,sha256,bytes} of manifest.payload){
  const payload=Map.prototype.get.call(files,path);
  if(!(payload instanceof Uint8Array)||payload.byteLength!==bytes||
   createHash('sha256').update(payload).digest('hex')!==sha256)throw TypeError('EXACT_ARCHIVE_PILOT_BUNDLE_PAYLOAD_DENIED');
 }
 return manifest;
}
