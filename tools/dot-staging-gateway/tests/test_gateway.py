import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch, MagicMock

root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('gateway',root/'gateway.py')
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
SHA='a'*40
RUN='12345678-1234-1234-1234-123456789abc'
def wire(body): return json.dumps(body).encode()
class GatewayTest(unittest.TestCase):
    def test_all_operations(self):
        for op in g.OPS:
            identifier=SHA if op in g.SHA_OPS+g.JOB_OPS else RUN if op in g.UUID_OPS else ''
            cmd=g.build(op,identifier)
            path, data, limit=g.route(cmd)
            self.assertIn(path,(g.STATUS,g.PREFLIGHT,g.OPERATIONS))
            self.assertEqual(g.shell_selection(['-c',g.FORCED],{'SSH_ORIGINAL_COMMAND':cmd}),cmd)
            if data is not None: self.assertLessEqual(len(data),80)
    def test_denial(self):
        for cmd in ('','bash','sudo -s','cat /etc/shadow','production','status;whoami','preflight\nstatus',
                    'deploy '+SHA+';id','deploy '+'b'*39,'deploy '+'B'*40,'paid start '+RUN+'\n',
                    'release job deploy-'+SHA+' --force','offline start /','readiness real_bank','ssh root@localhost',
                    'release sources https://evil.test','paid start','status '):
            with self.subTest(cmd=cmd):
                with self.assertRaises(ValueError): g.route(cmd)
                with self.assertRaises(ValueError): g.shell_selection(['-c',g.FORCED],{'SSH_ORIGINAL_COMMAND':cmd})
        for argv in ([],['-c','status'],['-c',g.FORCED,'x'],['-i']):
            with self.assertRaises(ValueError):g.shell_selection(argv,{'SSH_ORIGINAL_COMMAND':'status'})
        for op,id in (('status',SHA),('deploy',''),('paid start',SHA),('offline start',SHA+';x'),('shell','')):
            with self.assertRaises(ValueError):g.build(op,id)
    def test_exact_socket(self):
        for cmd,path,body in [('status',g.STATUS,b'status\n'),('preflight',g.PREFLIGHT,None),
                             ('deploy '+SHA,g.OPERATIONS,('deploy '+SHA+'\n').encode()),
                             ('paid start '+RUN,g.OPERATIONS,('paid start '+RUN+'\n').encode())]:
            with patch.object(g.socket,'socket') as mocked:
                conn=mocked.return_value.__enter__.return_value
                conn.makefile.return_value.__enter__.return_value.read.return_value=b'fixture'
                self.assertEqual(g.request(cmd),b'fixture')
                conn.connect.assert_called_once_with(path)
                if body is None:conn.sendall.assert_not_called()
                else:conn.sendall.assert_called_once_with(body)
        with patch.object(g.socket,'socket') as mocked:
            with self.assertRaises(ValueError):g.request('production')
            mocked.assert_not_called()
    def test_stdout_preflight(self):
        raw=f'ACTIVE_SHA {SHA}\nANALYZER_PREFLIGHT_OK\nPREFLIGHT_OK\n'.encode()
        self.assertEqual(g.normalize('preflight',raw)[0]['activeSha'],SHA)
        with self.assertRaises(ValueError):g.normalize('preflight',b'PREFLIGHT_OK\n')
        self.assertEqual(g.normalize('preflight',b'PREFLIGHT_FAILED SERVICE_UNAVAILABLE\n')[1],1)
    def test_status(self):
        b={'version':'cashneuro-staging-status/1','activeSha':SHA,'dataset':'goal_history','state':'ready','code':None,'paidCalls':0}
        self.assertEqual(g.normalize('readiness goal_history',wire(b))[1],0)
        for change in ({'paidCalls':False},{'activeSha':'fake'},{'dataset':'standard_ledger'},{'extra':'secret'}):
            with self.assertRaises(ValueError):g.normalize('readiness goal_history',wire({**b,**change}))
        with self.assertRaises(ValueError):g.normalize('status',wire(b))
    def test_operation_receipt(self):
        b={'phase':'queued','operation':'deploy','sha':SHA,'job':'deploy-'+SHA,'paidCalls':0}
        self.assertEqual(g.normalize('deploy '+SHA,wire(b))[0]['phase'],'queued')
        for change in ({'operation':'rollback'},{'sha':'b'*40},{'job':'deploy-'+'b'*40},{'phase':'active'},{'paidCalls':1}):
            with self.assertRaises(ValueError):g.normalize('deploy '+SHA,wire({**b,**change}))
        self.assertEqual(g.normalize('release job deploy-'+SHA,wire({'phase':'running','sha':SHA,'paidCalls':0}))[0]['phase'],'running')
        self.assertEqual(g.normalize('offline status '+SHA,wire({'phase':'passed','sha':SHA,'batches':10,'completedBatches':10,'checks':100,'paidCalls':0}))[0]['checks'],100)
        self.assertEqual(g.normalize('paid start '+RUN,wire({'phase':'queued','runId':RUN,'paidCalls':0}))[0]['runId'],RUN)
        bad={'phase':'blocked','code':'STAGING_PAID_OWNER_APPROVAL_REQUIRED','paidCalls':0}
        self.assertEqual(g.normalize('paid start '+RUN,wire(bad))[1],1)
    def test_release_source_and_status(self):
        body={'phase':'sources','paidCalls':0,'report':{'version':'cashneuro-public-source-preflight/2','paidCalls':0,'status':'BLOCKED'}}
        report,code=g.normalize('release sources',wire(body))
        self.assertEqual((report['sourceStatus'],code),('BLOCKED',1))
        body={'phase':'status','paidCalls':0,'transaction':{'phase':'active','sha':SHA,'previous':'b'*40}}
        self.assertEqual(g.normalize('release status',wire(body))[0]['transaction']['sha'],SHA)
        with self.assertRaises(ValueError):g.normalize('release status',wire({'phase':'queued','paidCalls':0}))
    def test_no_raw_output(self):
        body={'phase':'running','runId':RUN,'paidCalls':0,'secret':'secret-value','billing':{'calls':3,'secret':'secret-value'}}
        summary,_=g.normalize('paid status '+RUN,wire(body))
        self.assertEqual(summary['billing'],{'calls':3})
        self.assertNotIn('secret',json.dumps(summary))
    def test_public_log_boundary(self):
        report={"phase":"queued","runId":RUN,"code":"SECRET","billing":{"calls":7,"spentAtoms":"123"},"command":"paid start "+RUN,"host":"secret","paidCalls":0}
        self.assertEqual(g.public_summary(report),{"phase":"queued"})
        self.assertEqual(g.resolve_runner_command("paid start","",RUN),"paid start "+RUN)
        with self.assertRaises(ValueError):g.resolve_runner_command("paid start",RUN,RUN)
        with self.assertRaises(ValueError):g.resolve_runner_command("paid start","","")
    def test_workflow_shape(self):
        import yaml
        w=yaml.load((root.parents[1]/'.github/workflows/dot-staging-gateway.yml').read_text(),Loader=yaml.BaseLoader)
        self.assertEqual(set(w['on']),{'workflow_dispatch'})
        self.assertEqual(set(w['on']['workflow_dispatch']['inputs']['operation']['options']),set(g.OPS))
        job=w['jobs']['staging']
        self.assertEqual(job['permissions'],{'contents':'read','id-token':'write'})
        self.assertIn("refs/heads/main",job['if'])
        self.assertEqual(job["environment"],"dot-staging-gateway")
        self.assertIn("bna42rus/Financial-AI-Analyzer",job["if"])
        for step in job['steps']:
            if 'uses' in step: self.assertRegex(step['uses'],r'@[a-f0-9]{40}$')
        self.assertEqual(w['permissions'],{})
if __name__=='__main__': unittest.main()
