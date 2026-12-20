import {lstat,readFile} from 'node:fs/promises';
import {join} from 'node:path';

// Closed shape of our generated Vite index, not a general HTML sanitizer.
// Recognise one real module script in the head; never accept a resource name
// only present in a comment, title, other tag's attribute or preload link.
const attributes=String.raw`(?:[^>"'<]|"[^"]*"|'[^']*')*`;
const head=new RegExp(String.raw`^<!doctype html>\s*<html${attributes}>\s*<head>`, 'iu');
const headPart=new RegExp(String.raw`\s+|<!--[\s\S]*?-->|<title>[^<]*</title>|<(?:meta|link)\b${attributes}>|<script type="module" crossorigin src="(/assets/[A-Za-z0-9_-]+\.js)"></script>|</head>`, 'iyu');

export function connectedBrowserModule(html:string):string|null {
  const start=head.exec(html);
  if(!start)return null;
  headPart.lastIndex=start[0].length;
  let entry:string|null=null;
  for(let part=headPart.exec(html);part;part=headPart.exec(html)) {
    if(part[0].toLowerCase()==='</head>')return entry;
    if(part[1]!==undefined){
      if(entry!==null)return null;
      entry=part[1].slice(1);
    }
  }
  return null;
}

type Chunk={type:'chunk';fileName:string;isEntry:boolean;code:string;facadeModuleId:string|null};
type Asset={type:'asset';source:string|Uint8Array};

// Applies to the final bundle of both UIs, including non-connected builds.
// Deployment packaging repeats the closed index/file proof on the bytes it
// actually received; the browser smoke is what proves those bytes execute.
export function requireBrowserEntry(codePrefix:'WEB'|'CONTROL') {
  function inspect(bundle:Record<string,Chunk|Asset>,fail:(code:string)=>never) {
    const html=bundle['index.html'];
    const entries=Object.values(bundle).filter((part):part is Chunk=>part.type==='chunk'&&part.isEntry&&!!part.facadeModuleId?.endsWith('/index.html'));
    const path=html?.type==='asset'&&typeof html.source==='string'?connectedBrowserModule(html.source):null;
    if(entries.length!==1||!entries[0]?.code.trim()||entries[0].fileName!==path)fail(codePrefix+'_BROWSER_ENTRY_NOT_EMITTED');
    if(Object.values(bundle).some(part=>part.type==='chunk'&&!part.code.trim()))fail(codePrefix+'_JAVASCRIPT_CHUNK_EMPTY');
  }
  return {name:'cashneuro-require-browser-entry',apply:'build' as const,generateBundle:{order:'post' as const,
    handler(this:{error(code:string):never},_options:unknown,bundle:Record<string,Chunk|Asset>){inspect(bundle,code=>this.error(code));},
  }};
}

export async function assertConnectedBrowserEntry(dist:string):Promise<string> {
  async function regular(name:string) {
    const path=join(dist,name);
    try {
      if(!(await lstat(path)).isFile())throw Error('wrong file type');
      return await readFile(path,'utf8');
    } catch {throw Error('CONNECTED_BROWSER_ENTRY_ARTIFACT_INVALID');}
  }
  const entry=connectedBrowserModule(await regular('index.html'));
  if(!entry||!(await regular(entry)).trim())throw Error('CONNECTED_BROWSER_ENTRY_ARTIFACT_INVALID');
  return entry;
}
