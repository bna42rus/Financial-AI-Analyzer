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

/** Static inventory only: direct tests, or one explicit serial suite level.
 * No computed titles, dynamic registration, nested subtests, skips or aliases.
 * Suite names are part of the selected full test names and checked evidence. */
export async function literalRecognitionHttpTestInventory(source){
  const [{API},ast]=await Promise.all([compiler('typescript/unstable/sync'),compiler('typescript/unstable/ast')]);
  const api=new API({cwd:apiDirectory,fs:{readFile:file=>file===fixture?source:undefined}});
  try{
    const snapshot=api.updateSnapshot({openFiles:[fixture]});
    try{
      const program=snapshot.getDefaultProjectForFile(fixture)?.program;
      const file=program?.getSourceFile(fixture);
      if(!file||program.getSyntacticDiagnostics(fixture).length)invalid();
      const accepted=new Set(),cases=[],suites=new Set();
      const imports=file.statements.filter(s=>ast.isImportDeclaration(s)&&s.moduleSpecifier.text==='node:test');
      if(imports.length!==1)invalid();
      const declaration=imports[0],{importClause:clause}=declaration;
      if(!clause||clause.name||clause.isTypeOnly||!clause.namedBindings||!ast.isNamedImports(clause.namedBindings))invalid();
      const imported=new Set();
      for(const field of clause.namedBindings.elements){
        const name=field.name.text;
        if(field.propertyName||imported.has(name))invalid();
        if(field.isTypeOnly?name!=='TestContext':!['test','describe','after','before','afterEach','beforeEach'].includes(name))invalid();
        imported.add(name);
        if(!field.isTypeOnly&&['test','describe'].includes(name))accepted.add(field.name);
      }
      if(!imported.has('test'))invalid();
      accepted.add(declaration.moduleSpecifier);
      const literal=title=>{
        if(!title||!ast.isStringLiteral(title)||!title.text||title.text!==title.text.trim()||
           title.text.length>300||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(title.text))invalid();
        return title.text;
      };
      const callback=value=>value&&(ast.isArrowFunction(value)||ast.isFunctionExpression(value));
      const inspect=(statements,suite=null)=>{
        for(const statement of statements){
          if(!ast.isExpressionStatement(statement)||!ast.isCallExpression(statement.expression))continue;
          const {expression:callee,arguments:args,questionDotToken}=statement.expression;
          if(!ast.isIdentifier(callee)||!['test','describe'].includes(callee.text))continue;
          if(questionDotToken)invalid();
          if(callee.text==='test'){
            if(args.length!==2||!callback(args[1]))invalid();
            const title=literal(args[0]);
            cases.push({name:suite===null?title:suite+' '+title,title,suite,nesting:suite===null?0:1});
            accepted.add(callee);continue;
          }
          // Serial one-level suite; require the explicit setting because the
          // fixture has shared database variables and setup/teardown hooks.
          if(suite!==null||!imported.has('describe')||args.length!==3||!callback(args[2])||!ast.isBlock(args[2].body))invalid();
          const title=literal(args[0]),options=args[1];
          if(suites.has(title)||!ast.isObjectLiteralExpression(options)||options.properties.length!==1)invalid();
          const prop=options.properties[0];
          if(!ast.isPropertyAssignment(prop)||!ast.isIdentifier(prop.name)||prop.name.text!=='concurrency'||
             prop.initializer.kind!==ast.SyntaxKind.FalseKeyword)invalid();
          suites.add(title);accepted.add(callee);
          const before=cases.length;inspect(args[2].body.statements,title);
          if(cases.length===before)invalid();
        }
      };
      inspect(file.statements);
      if(imported.has('describe')!==Boolean(suites.size))invalid();
      const walk=node=>{
        if(!accepted.has(node)){
          const parent=node.parent;
          if(ast.isIdentifier(node)&&['test','describe'].includes(node.text)&&!(node.text==='test'&&parent&&ast.isPropertyAccessExpression(parent)&&
             parent.name===node&&ast.isRegularExpressionLiteral(parent.expression)))invalid();
          if((ast.isStringLiteral(node)||ast.isNoSubstitutionTemplateLiteral(node))&&(node.text==='node:test'||
             ['test','describe'].includes(node.text)&&parent&&ast.isElementAccessExpression(parent)))invalid();
        }
        node.forEachChild(walk);
      };
      walk(file);
      if(cases.length<shardCount||new Set(cases.map(c=>c.name)).size!==cases.length||
         new Set(cases.map(c=>c.title)).size!==cases.length)invalid();
      // Node's filter may match a leaf's title or its full path. No selected
      // full title may accidentally select a different leaf or entire suite.
      for(const c of cases)if(suites.has(c.name)||suites.has(c.title)||
         cases.some(other=>other!==c&&other.title===c.name))invalid();
      return cases;
    }finally{snapshot.dispose();}
  }finally{api.close();}
}
export async function literalRecognitionHttpTestNames(source){
  return (await literalRecognitionHttpTestInventory(source)).map(c=>c.name);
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
  const details=inventory.map(c=>typeof c==='string'?{name:c,title:c,suite:null,nesting:0}:c);
  const names=details.map(c=>c.name);
  const {selection,pattern}=selectRecognitionHttpCases(names,shard);
  const chosen=details.filter(c=>selection.includes(c.name));
  return {pattern,manifest:{shard:Number(shard),shardCount,totalCases:names.length,selectedCases:selection.length,
    sourceSha256:digest(sourceBytes),inventorySha256:digest(JSON.stringify(names)),
    selectionSha256:digest(JSON.stringify(selection)),cases:selection,
    caseDetails:chosen,caseDetailsSha256:digest(JSON.stringify(chosen))}};
}

async function currentRecognitionHttpShard(shard){
  const bytes=readFileSync(fixture);
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  return recognitionHttpShardManifest(bytes,await literalRecognitionHttpTestInventory(source),shard);
}

export async function prepareRecognitionHttpShard(shard,reportDirectory){
  const {manifest,pattern}=await currentRecognitionHttpShard(shard);
  writeFileSync(join(reportDirectory,manifestFile),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  return pattern;
}

/** Optional machine-reading companion to the unchanged TAP reporter. Exclude
 * diagnostic text; file-only phantom passes cannot match the expected names. */
export default async function* recognitionHttpShardReporter(events){
  const outcomes=[],suiteOutcomes=[];
  let summary=null;
  for await(const {type,data} of events){
    if(type==='test:pass'||type==='test:fail'){
      const passed=type==='test:pass'&&!data.skip&&!data.todo,fixtureMatch=data.file===fixture;
      if(data.details?.type==='suite')suiteOutcomes.push({name:data.name,nesting:data.nesting,fixture:fixtureMatch,passed});
      else {
        const suite=data.nesting===1&&typeof data.details?.classname==='string'?data.details.classname:null;
        outcomes.push({name:suite===null?data.name:suite+' '+data.name,title:data.name,suite,nesting:data.nesting,
          fixture:fixtureMatch,passed});
      }
    }
    if(type==='test:summary'&&!data.file)summary={success:data.success,counts:data.counts};
  }
  yield JSON.stringify({outcomes,suiteOutcomes,summary})+'\n';
}

export function verifyRecognitionHttpShardReport(manifest,report,expected){
  if(!isDeepStrictEqual(manifest,expected)||!report)evidenceInvalid();
  const {cases,caseDetails}=expected,{outcomes,suiteOutcomes,summary}=report;
  if(!Array.isArray(outcomes)||outcomes.length!==cases.length||summary?.success!==true||
     summary.counts?.tests!==cases.length||summary.counts.passed!==cases.length||
     !['failed','skipped','todo','cancelled'].every(key=>summary.counts[key]===0))evidenceInvalid();
  if(!Array.isArray(caseDetails)||caseDetails.length!==cases.length)evidenceInvalid();
  const remaining=new Map(caseDetails.map(c=>[c.name,c]));
  for(const entry of outcomes){
    const c=remaining.get(entry?.name);
    if(!c||entry.title!==c.title||entry.suite!==c.suite||entry.nesting!==c.nesting||entry.fixture!==true||
       entry.passed!==true||!remaining.delete(entry.name))evidenceInvalid();
  }
  if(remaining.size)evidenceInvalid();
  const suites=new Set(caseDetails.flatMap(c=>c.suite===null?[]:[c.suite]));
  if(!Array.isArray(suiteOutcomes)||suiteOutcomes.length!==suites.size||summary.counts.suites!==suites.size)evidenceInvalid();
  for(const e of suiteOutcomes)if(!e||e.nesting!==0||e.fixture!==true||e.passed!==true||!suites.delete(e.name))evidenceInvalid();
  if(suites.size)evidenceInvalid();
  return cases.length;
}

export async function verifyRecognitionHttpShard(shard,reportDirectory){
  const load=name=>JSON.parse(readFileSync(join(reportDirectory,name),'utf8'));
  const {manifest:expected}=await currentRecognitionHttpShard(shard);
  return verifyRecognitionHttpShardReport(load(manifestFile),load(reportFile),expected);
}
