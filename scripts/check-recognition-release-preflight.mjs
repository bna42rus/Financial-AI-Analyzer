import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const repo = new URL('../', import.meta.url);
const sha40 = /^[a-f0-9]{40}$(?![\s\S])/u;
const packageSha256 = 'e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d';
const contracts = Object.freeze({
  'implementation-manifest.json': '0f36067eaf58e00f0da8e20bb693f2f5ecdaf6bc5b5fcd165708012a26283483',
  'registry-v11.json': '159d4698b5b60e70dcf2a7a63ffc48c5fe55f0b9a8d51b0a0a1a729b43c7ead4',
  'model-prompt-v11.md': '180efa4d78d013eab0b51992ffe9ae3203f6fac4b81600a33329ab54b9c58ef4',
  'semantic.schema.json': '1a061e00c5ff5334468d113b7e6dd35d6ba52251df09dbf4f3e6362ce2da8df0',
  'plan.schema.json': '2ac4430b29a3a53baa36753c219a613490328c772cef731c4cf30f78a24801ee',
  'request-byte-policy.json': '6d5c4b0c519281a5a79eed0fcf982624371248f51d09aa6f08b2537bc2125e70',
});
// Files which select the HTTP runtime. A changed dispatcher is unreviewed,
// never implicitly release-ready. Feature work underneath this boundary
// can continue on later exact SHAs without changing the boot audit.
const auditedBoot = Object.freeze({
  'apps/api/src/main.ts': 'd8480e73b917b5fce835c0fcc336b27212490c0c602e42af16cc29ad952f3fc3',
  // Independently reviewed test-only bootstrap: the expense and purchase
  // fixtures are only passed to the scoped transcript verifier. There is
  // still no second argument at the production createServer call site.
  'apps/api/src/server.ts': '0f7c4edeaf6df7dca055ade8d1adaa6ba6902a70b12127f8c3ab90d7324f4dfb',
});

const unsatisfiedAdmissions = Object.freeze([
  'C04_C10_APPLICATION_CONTRACTS_NOT_ATTESTED',
  'AUTHENTICATED_STATEMENT_WINDOW_NOT_ATTESTED',
  'POSTGRES_ERASURE_RESTORE_NOT_ATTESTED',
  'PUBLIC_10A_COMPLETION_NOT_ATTESTED',
  'INDEPENDENT_10B_NOT_ATTESTED',
  'LIVE_ONE_MODEL_QUALITY_AND_COST_NOT_ATTESTED',
  'OWNER_DEPLOYMENT_APPROVAL_NOT_ATTESTED',
]);

const checkedPins=(pins,evidence)=>Object.keys(pins).map(file=>({
  file,matches:Array.isArray(evidence)&&evidence.filter(x=>x?.file===file).length===1&&
    evidence.some(x=>x.file===file&&x.matches===true),
}));

/** This is a gate, not a way to install or enable either product. There is
 * intentionally no affirmative admission path from operator-supplied JSON,
 * a connected bundle, a legacy R11 flag, or an offline syntax/fixture check. */
export function recognitionOperatorReport({expectedSha, head, tree, clean, packageStatus, contractPins, bootPins}) {
  const validHead = typeof head === 'string' && sha40.test(head);
  const validTree = typeof tree === 'string' && sha40.test(tree);
  const expectedMatch = validHead && expectedSha === head;
  const blockers = [];
  if (!expectedMatch || !validTree) blockers.push('EXACT_CANDIDATE_SHA_NOT_VERIFIED');
  if (clean !== true) blockers.push('CANDIDATE_CHECKOUT_NOT_CLEAN');
  if (packageStatus === 'missing') blockers.push('APPROVED_PACKAGE_NOT_PROVIDED');
  else if (packageStatus === 'unreadable') blockers.push('APPROVED_PACKAGE_NOT_READABLE');
  else if (packageStatus !== 'match') blockers.push('APPROVED_PACKAGE_HASH_MISMATCH');
  const activeContracts=checkedPins(contracts,contractPins),auditSources=checkedPins(auditedBoot,bootPins);
  if (!activeContracts.every(x => x.matches)) blockers.push('ACTIVE_CONTRACT_HASH_MISMATCH');
  blockers.push(auditSources.every(x => x.matches) ? 'RECOGNITION_RUNTIME_TEST_ONLY' : 'RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED');
  blockers.push(...unsatisfiedAdmissions);
  return {
    version: 'cashneuro-recognition-operator-preflight/1',
    decision: 'BLOCKED',
    deploymentAuthorized: false, deployed: false, paidCalls: 0,
    git: {revision: validHead ? head : null, tree: validTree ? tree : null, expectedMatch, clean: clean === true},
    package: {approvedSha256: packageSha256, status: packageStatus},
    contractPins:activeContracts, bootPins:auditSources,
    legacy: 'The legacy R11 selector and connected artifact do not enable or attest Recognition.',
    blockers,
  };
}

function git(cwd, args) {
  const result = spawnSync('git',['--no-optional-locks',...args], {cwd, encoding:'utf8', stdio:['ignore','pipe','pipe'], timeout:10000});
  return result.status === 0 ? result.stdout.trim() : null;
}

async function hashFile(url) {
  try {
    return createHash('sha256').update(await readFile(url)).digest('hex');
  } catch {
    return null;
  }
}

async function checkPackage(filename) {
  if (filename === undefined) return 'missing';
  try {
    const info = await stat(filename);
    if (!info.isFile() || info.size === 0 || info.size > 64*1024*1024) return 'unreadable';
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const piece of createReadStream(filename)) {
      bytes += piece.length;
      if (bytes > info.size) return 'unreadable';
      hash.update(piece);
    }
    if (bytes !== info.size) return 'unreadable';
    return hash.digest('hex') === packageSha256 ? 'match' : 'mismatch';
  } catch {
    return 'unreadable';
  }
}

export async function inspectRecognitionCandidate({expectedSha, approvedPackage, root=repo}) {
  const cwd = fileURLToPath(root);
  const head = git(cwd,['rev-parse','--verify','HEAD']);
  const tree = git(cwd,['rev-parse','--verify','HEAD^{tree}']);
  const cleanBefore = git(cwd,['status','--porcelain=v1','--untracked-files=normal']) === '';
  const compare = (pins, prefix='') => Promise.all(Object.entries(pins).map(async ([file, sha]) => ({
    file, matches: await hashFile(new URL(prefix+file, root)) === sha,
  })));
  const [packageStatus,contractPins,bootPins] = await Promise.all([
    checkPackage(approvedPackage),compare(contracts,'packages/analyzer/contracts/recognition/'),compare(auditedBoot),
  ]);
  const sameHead = head !== null && git(cwd,['rev-parse','--verify','HEAD']) === head;
  const clean = cleanBefore && sameHead && git(cwd,['status','--porcelain=v1','--untracked-files=normal']) === '';
  return recognitionOperatorReport({expectedSha, head:sameHead?head:null,tree:sameHead?tree:null,clean,packageStatus,contractPins,bootPins});
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args=process.argv.slice(2);
  if (!(args.length===2||args.length===4) || args[0]!=='--sha' || !sha40.test(args[1]??'') ||
      (args.length===4 && (args[2]!=='--package'||!args[3]))) {
    console.error('RECOGNITION_PREFLIGHT_USAGE: --sha <full Git SHA> [--package <approved final ZIP>]');
    process.exitCode=2;
  } else {
    try {
      const report=await inspectRecognitionCandidate({expectedSha:args[1],approvedPackage:args[3]});
      console.log(JSON.stringify(report,null,2));
    } catch {
      console.error('RECOGNITION_PREFLIGHT_FAILED');
    }
    process.exitCode=2;
  }
}
