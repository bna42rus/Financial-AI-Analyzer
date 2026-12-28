"""TEST ONLY. Real campaign algorithm over a loopback-only PG/HTTP fixture.
Never reads production configuration, sends remote requests or grants a permit."""
import json,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import campaign as c
def rpc(op,*args):
    print(json.dumps({'op':op,'args':args}),flush=True)
    b=sys.stdin.buffer.readline(1000000);assert b
    r=json.loads(b);assert 'error' not in r,r.get('error');return r.get('value')
class IO:
    def __init__(self,f):self.f=f
    def save(self,s):self.f.write_text(json.dumps(s))
    def cancelled(self):return False
    def capacity(self,d,*args):return 100*c.ATOM
    def prepare(self,j,p):j.update(rpc('prepare',j,p))
    def publish(self,j):rpc('publish',j)
    def report(self,j):return rpc('report',j)
    def retire(self,j):rpc('retire',j)
    def send(self,j,ch,id,t):rpc('send',j,ch,id,t)
    def emit(self,r):rpc('result',r)
x=rpc('init');ds='empty_workspace';suite=json.loads((Path(__file__).parent/'suites.json').read_text())['datasets'][ds]
picks={ds:[s for s in suite if s['id'] in ['local-deposit','liquidity']]}
with tempfile.TemporaryDirectory() as d:
    f=Path(d)/'state.json';io=IO(f);st=c.new_state('a'*40,'smoke-v1','simulated','100',8,[ds],x['manifest'],'e'*64)
    first=c.execute(st,picks,int(x['unit']),io)
    again=c.execute(json.loads(f.read_text()),picks,int(x['unit']),io)
    assert first==again and first['status']=='FINISHED';rpc('finished',first)
