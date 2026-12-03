"""Inspect a failed live Staging turn and active Cloud.ru catalog access without sending a completion."""

import argparse
import hmac
import json
import os
from pathlib import Path
import re
import runpy
import stat
import subprocess
from uuid import UUID


CATALOG = r"""
import {readFileSync} from 'node:fs';

const apiKey=readFileSync(0,'utf8');
try {
 const response=await fetch('https://foundation-models.api.cloud.ru/v1/models',{
   headers:{authorization:'Bearer '+apiKey,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000),
 });
 const result={http:response.status,modelListed:null};
 const reader=response.body?.getReader();
 try {
  if(response.ok&&reader){
   let size=0;
   const parts=[];
   for(;;){
    const part=await reader.read();
    if(part.done)break;
    size+=part.value.byteLength;
    if(size>524288)throw Error('CATALOG_TOO_LARGE');
    parts.push(part.value);
   }
   const data=JSON.parse(Buffer.concat(parts).toString('utf8')).data;
   if(Array.isArray(data))result.modelListed=data.some(model=>model?.id==='openai/gpt-oss-120b');
  }
 }catch{result.code='CATALOG_BODY_UNAVAILABLE';}
 finally{await reader?.cancel().catch(()=>{});}
 console.log(JSON.stringify(result));
}catch(error){
 const allowed=['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET','CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE'];
 const code=error?.cause?.code;
 console.log(JSON.stringify({http:null,modelListed:null,code:error?.name==='TimeoutError'?'TIMEOUT':allowed.includes(code)?code:'CATALOG_UNREACHABLE'}));
}
"""


def private_settings(path, allowed_uids):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)) as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid not in allowed_uids
                or info.st_mode & 0o077 or info.st_size > 65536):
            raise RuntimeError('PRIVATE_CONFIGURATION_REQUIRED')
        settings = json.load(stream)
    if not isinstance(settings, dict) or settings.get('realm') != 'staging/finance':
        raise RuntimeError('STAGING_CONFIGURATION_REQUIRED')
    return settings


def key(settings):
    value = settings.get('apiKey')
    if not isinstance(value, str) or not re.fullmatch(r'[\x21-\x7e]{20,512}', value):
        raise RuntimeError('ASSISTANT_KEY_INVALID')
    return value


def emit(label, result):
    print(label + ' ' + json.dumps(result, ensure_ascii=False), flush=True)


def inspect_request(settings, request_id, email):
    cost = runpy.run_path(str(Path(__file__).with_name('diagnose-analyzer-cost-staging.py')))
    account = cost['account']
    report = json.loads(account.run(['docker', 'exec', '-i', account.database(), 'sh', '-c',
        'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],
        cost['query'](settings, [request_id], account_email=email)))
    if not report.get('accountFound'):
        raise RuntimeError('COST_ACCOUNT_NOT_FOUND')
    request, = report['requests']
    if not request.get('requestFound'):
        raise RuntimeError('RETEST_REQUEST_NOT_FOUND')
    request_fields = ('id', 'transport', 'calls', 'inputTokens', 'outputTokens', 'spentAtoms', 'heldAtoms')
    return {'request': {field: request[field] for field in request_fields}, 'monthHeldAtoms': report['heldAtoms']}


def inspect_catalog(configured):
    runtime_dir = Path('/run/cashneuro-assistant-finance')
    info = runtime_dir.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid == 0 or info.st_mode & 0o077:
        raise RuntimeError('ASSISTANT_RUNTIME_DIRECTORY_INVALID')
    runtime_key = key(private_settings(runtime_dir / 'assistant-cloud.json', {0, info.st_uid}))
    result = subprocess.run(['/usr/bin/node', '--input-type=module', '-e', CATALOG],
                            input=runtime_key, text=True, capture_output=True, timeout=16)
    if result.returncode:
        raise RuntimeError('CLOUD_CATALOG_CHECK_FAILED')
    return {'keyMatchesConfig': hmac.compare_digest(runtime_key, key(configured)), **json.loads(result.stdout)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--request', type=UUID, required=True)
    parser.add_argument('--email', required=True)
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise RuntimeError('ROOT_REQUIRED')
    configured = private_settings('/etc/cashneuro/ai/assistant-staging.json', {0})
    for label, probe in (
        ('RETEST_REQUEST', lambda: inspect_request(configured, str(args.request), args.email)),
        ('CLOUD_CATALOG', lambda: inspect_catalog(configured)),
    ):
        try:
            emit(label, {'paidCalls': 0, **probe()})
        except (OSError, ValueError, TypeError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
            code = str(error) if isinstance(error, RuntimeError) and re.fullmatch('[A-Z_]{3,80}', str(error)) else 'PROBE_FAILED'
            emit(label, {'paidCalls': 0, 'code': code})


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, RuntimeError) as error:
        code = str(error) if isinstance(error, RuntimeError) and re.fullmatch('[A-Z_]{3,80}', str(error)) else 'CONFIGURATION_UNAVAILABLE'
        emit('RETEST_DIAGNOSTIC', {'paidCalls': 0, 'code': code})
        raise SystemExit(1)
