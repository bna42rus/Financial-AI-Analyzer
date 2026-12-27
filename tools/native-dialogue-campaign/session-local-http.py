"""Local-only QA companion. Redirect only the native private IPC/file boundary;
the application, session cookie handling, loopback HTTP and PG are real."""
import datetime as dt,importlib.util,json,os,sys,uuid
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlparse
root=Path(__file__).resolve().parents[2];assert urlparse(os.environ['SECURITY_TEST_DATABASE_URL']).hostname=='127.0.0.1'
mod=root/'scripts/staging-operations';sys.path.insert(0,str(mod))
import campaign_session as sc
import paid
owners={'empty_workspace':'first','goal_history':'second'};pw=os.environ.pop('CN_LOCAL_FIXTURE_PASSWORD')
account=lambda ds:{'dataSet':ds,'password':pw,'email':owners[ds]+'@example.test','chatSlots':1}
sha='1'*40
h=sc.Host(sha,owners,account,paid.bridge_http)
try:
 for i,ds in enumerate(['empty_workspace','empty_workspace','goal_history','empty_workspace','goal_history','goal_history']):
  rid=str(uuid.uuid4());run=str(uuid.uuid4())
  dp={'runId':run,'userId':owners[ds],'dataset':ds,'expiresAt':(dt.datetime.now(dt.timezone.utc)+dt.timedelta(minutes=10)).isoformat(),'requests':[{'id':rid,'questionSha256':'a'*64}]}
  title='Автопроверка: QA';h.bind(dp,['case'],[title],[title])
  with patch.object(sc,'blob',return_value=dp):
   for stage in ('before_grant','before_worker','worker'):
    def get(path):
     return h.handle({'version':sc.VERSION,'sha':sha,'run':run,'stage':stage,'request':{'op':'http','method':'GET','path':path}})
    sess=get('/session');assert sess['status']==200 and sess['cookies']==[] and json.loads(sess['body'])['email']==account(ds)['email']
    assert json.loads(get('/health')['body'])['profile']=='finance'
 print('NATIVE_SESSION_TRANSPORT_OK')
finally:h.stop()
