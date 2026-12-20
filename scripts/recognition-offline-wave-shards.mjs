// Inventory/evidence for the existing offline launcher. Never imports or
// evaluates the test fixture to discover cases; there is no CLI here.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

const apiDirectory=fileURLToPath(new URL('../apps/api/',import.meta.url));
const fixture=join(apiDirectory,'test/analyzer-recognition-http-postgres.test.ts');
const requireApi=createRequire(new URL('../apps/api/package.json',import.meta.url));
const compiler=name=>import(pathToFileURL(requireApi.resolve(name)).href);
const digest=value=>createHash('sha256').update(value).digest('hex');
const invalid=()=>{throw new Error('RECOGNITION_HTTP_SHARD_INVENTORY_INVALID');};
const evidenceInvalid=()=>{throw new Error('RECOGNITION_HTTP_SHARD_EVIDENCE_INVALID');};
const shardCount=4;

/** Node's test filter can exit successfully after nothing but a file-level
 * event. Accept only direct, named top-level registrations, not a computed
 * title, wrapper, nested test, skip/only or ambiguous node:test import. */
export async function literalRecognitionHttpTestNames(source){
  const [{API},ast]=await Promise.all([compiler('typescript/unstable/sync'),compiler('typescript/unstable/ast')]);
  const api=new API({cwd:apiDirectory,fs:{readFile:file=>file===fixture?source:undefined}});
  try{
    const snapshot=api.updateSnapshot({openFiles:[fixture]});
    try{
      const program=snapshot.getDefaultProjectForFile(fixture)?.program;
      const file=program?.getSourceFile(fixture);
      if(!file||program.getSyntacticDiagnostics(fixture).length)invalid();
      const accepted=new Set(),names=[];
      const imports=file.statements.filter(s=>ast.isImportDeclaration(s)&&s.moduleSpecifier.text==='node:test');
      if(imports.length!==1)invalid();
      const declaration=imports[0],{importClause:clause}=declaration;
      if(!clause||clause.name||clause.isTypeOnly||!clause.namedBindings||!ast.isNamedImports(clause.namedBindings))invalid();
      const imported=new Set();
      for(const field of clause.namedBindings.elements){
        const name=field.name.text;
        if(field.propertyName||imported.has(name))invalid();
        // This is the single erased helper type used by the fixture. It
        // does not add a runtime alias or affect the declaration inventory.
        if(field.isTypeOnly?name!=='TestContext':!['test','after','before','afterEach','beforeEach'].includes(name))invalid();
        imported.add(name);
        if(!field.isTypeOnly&&name==='test')accepted.add(field.name);
      }
      if(!imported.has('test'))invalid();
      accepted.add(declaration.moduleSpecifier);
      for(const statement of file.statements){
        if(!ast.isExpressionStatement(statement)||!ast.isCallExpression(statement.expression))continue;
        const {expression:callee,arguments:args,questionDotToken}=statement.expression;
        if(!ast.isIdentifier(callee)||callee.text!=='test')continue;
        const title=args[0],callback=args[1];
        if(questionDotToken||args.length!==2||!title||!ast.isStringLiteral(title)||!callback||
           !(ast.isArrowFunction(callback)||ast.isFunctionExpression(callback))||
           !title.text||title.text!==title.text.trim()||title.text.length>300||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(title.text))invalid();
        accepted.add(callee);names.push(title.text);
      }
      const walk=node=>{
        if(!accepted.has(node)){
          const parent=node.parent;
          if(ast.isIdentifier(node)&&node.text==='test'&&!(parent&&ast.isPropertyAccessExpression(parent)&&
             parent.name===node&&ast.isRegularExpressionLiteral(parent.expression)))invalid();
          if((ast.isStringLiteral(node)||ast.isNoSubstitutionTemplateLiteral(node))&&(node.text==='node:test'||
             node.text==='test'&&parent&&ast.isElementAccessExpression(parent)))invalid();
        }
        node.forEachChild(walk);
      };
      walk(file);
      if(names.length<shardCount||new Set(names).size!==names.length)invalid();
      return names;
    }finally{snapshot.dispose();}
  }finally{api.close();}
}

export function selectRecognitionHttpCases(names,shard){
  if(!['1','2','3','4'].includes(shard)||typeof RegExp.escape!=='function'||names.length<shardCount||new Set(names).size!==names.length)invalid();
  const i=Number(shard)-1,base=Math.floor(names.length/shardCount),extra=names.length%shardCount;
  const start=i*base+Math.min(i,extra),selection=names.slice(start,start+base+Number(i<extra));
  const pattern='^(?:'+selection.map(name=>RegExp.escape(name)).join('|')+')$(?![\\s\\S])';
  if(!selection.length||Buffer.byteLength(pattern)>32_768)invalid();
  return {selection,pattern};
}

const manifestFile='shard-cases.json',reportFile='shard-observed.json';
export function recognitionHttpShardManifest(sourceBytes,inventory,shard){
  const {selection,pattern}=selectRecognitionHttpCases(inventory,shard);
  return {pattern,manifest:{shard:Number(shard),shardCount,totalCases:inventory.length,selectedCases:selection.length,
    sourceSha256:digest(sourceBytes),inventorySha256:digest(JSON.stringify(inventory)),
    selectionSha256:digest(JSON.stringify(selection)),cases:selection}};
}

async function currentRecognitionHttpShard(shard){
  const bytes=readFileSync(fixture);
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  return recognitionHttpShardManifest(bytes,await literalRecognitionHttpTestNames(source),shard);
}

export async function prepareRecognitionHttpShard(shard,reportDirectory){
  const {manifest,pattern}=await currentRecognitionHttpShard(shard);
  writeFileSync(join(reportDirectory,manifestFile),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  return pattern;
}

/** Optional machine-reading companion to the unchanged TAP reporter. Exclude
 * diagnostic text; file-only phantom passes cannot match the expected names. */
export default async function* recognitionHttpShardReporter(events){
  const outcomes=[];
  let summary=null;
  for await(const {type,data} of events){
    if(type==='test:pass'||type==='test:fail')outcomes.push({name:data.name,nesting:data.nesting,
      fixture:data.file===fixture,passed:type==='test:pass'&&!data.skip&&!data.todo});
    if(type==='test:summary'&&!data.file)summary={success:data.success,counts:data.counts};
  }
  yield JSON.stringify({outcomes,summary})+'\n';
}

export function verifyRecognitionHttpShardReport(manifest,report,expected){
  // Check against a fresh derivation for the launcher's exact requested shard.
  // A self-consistent manifest for another slice is not run evidence.
  if(!isDeepStrictEqual(manifest,expected)||!report)evidenceInvalid();
  const {cases}=expected,{outcomes,summary}=report;
  if(!Array.isArray(outcomes)||outcomes.length!==cases.length||summary?.success!==true||
     summary.counts?.tests!==cases.length||summary.counts.passed!==cases.length||
     !['failed','skipped','todo','cancelled'].every(key=>summary.counts[key]===0))evidenceInvalid();
  const remaining=new Set(cases);
  for(const entry of outcomes)if(!entry||entry.nesting!==0||entry.fixture!==true||entry.passed!==true||!remaining.delete(entry.name))evidenceInvalid();
  if(remaining.size)evidenceInvalid();
  return cases.length;
}

export async function verifyRecognitionHttpShard(shard,reportDirectory){
  const load=name=>JSON.parse(readFileSync(join(reportDirectory,name),'utf8'));
  const {manifest:expected}=await currentRecognitionHttpShard(shard);
  return verifyRecognitionHttpShardReport(load(manifestFile),load(reportFile),expected);
}
