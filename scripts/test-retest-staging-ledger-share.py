"""One-paste retest from outside a checkout, with a TTY and no Timeweb or provider."""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT=Path(__file__).with_name('retest-staging-ledger-share.sh').resolve()
BASE='6d94d2c9ee593f4884ac6c7aac519984dcb7d57f'
NEW='a'*40
CASE='expense-category-share-conversational'

class Retest(unittest.TestCase):
    def shell(self,mode):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); state=root/'state'; state.write_text(BASE)
            def binary(name,s):
                p=root/name;p.write_text(s);p.chmod(0o700)
            binary('systemctl','#!/bin/sh\necho /srv/cashneuro/staging/backend-releases/$(cat "$HOME/state")/apps/api\n')
            binary('git','''#!/bin/sh
case "$3" in
 rev-parse) echo "$NEW";;
 show) echo 'echo "$NEW" >"$HOME/state"';;
 *) exit 99;;
esac
''')
            binary('sudo','''#!/usr/bin/python3
import json,sys,os
from pathlib import Path
mode=os.environ['MODE']; id=os.environ['CASE']
args=sys.argv[4:];p=Path(os.environ['HOME'])/'sends'
if args==['--report','remaining-public-ledger-v1']:
 print(json.dumps({'case':id,'status':'FAIL','requestId':'9211a0ed-d0b3-4bc2-b615-e30777f89f6f','runId':'97cc9ac6-2cfe-440b-9198-98ad72968c01'}))
 print(json.dumps({'status':'PREVIOUS_BATCH_NO_RESEND','batchStatus':'COMPLETE_WITH_FAILURES','stopReason':None,
  'historicalPassSha':'58f41623e87959d4637d82c518e84c459b199499','historicalPassed':173,
  'campaignScenarios':347,'currentReleaseCases':174,'passed':173,'failed':1,'notRun':[],
  'failures':[{'case':id}],'totals':{'modelCallsConfirmed':0,'serverOnlyVerified':174},
  'priorSettledRub':'0.54280484','combinedConfirmedRub':'0.9' if mode=='bad_prior' else '0.54280484','combinedOwnerCapRub':'10'}));sys.exit(1)
if args!=['--run',id,'--max-rub','2.22520192','--confirm-run',id] or not sys.stdin.isatty():sys.exit(9)
assert not p.exists();p.write_text(id)
print(json.dumps({'case':id,'status':'PASS','ok':True,'observedRoute':'server','datasetUnchanged':True}))
print(json.dumps({'batchStatus':'PASS','checksPassed':18,'checksFailed':0,'totals':{'processedCases':1,
 'serverOnlyVerified':0 if mode=='paid' else 1,'modelCallsConfirmed':int(mode=='paid'),'finalConfiguredCostRub':'0.20' if mode=='paid' else '0'}}))
''')
            ret=subprocess.run(['script','-qec',f'bash {SCRIPT} /example {NEW}','/dev/null'],cwd=d,env={
                **os.environ,'PATH':str(root)+':'+os.environ['PATH'],'HOME':d,'MODE':mode,'CASE':CASE,'NEW':NEW},
                capture_output=True,text=True,timeout=10)
            return ret.returncode,ret.stdout,state.read_text().strip(),(root/'sends').exists()
    def test_exact_history_and_one_server_case(self):
        rc,out,state,sent=self.shell('ok')
        self.assertEqual((rc,state,sent),(0,NEW,True),out);self.assertIn('"combinedConfirmedRub": "0.54280484"',out)
    def test_changed_prior_stops_before_deployment_or_send(self):
        rc,out,state,sent=self.shell('bad_prior')
        self.assertNotEqual(rc,0,out);self.assertEqual((state,sent),(BASE,False))
    def test_nonlocal_receipt_not_credited(self):
        rc,out,_,_=self.shell('paid')
        self.assertNotEqual(rc,0,out);self.assertIn('"status": "NOT_PASSED"',out);self.assertIn('0.74280484',out)

if __name__=='__main__':unittest.main()
