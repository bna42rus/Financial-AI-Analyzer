import type { PoolClient } from 'pg';
import { HttpError } from './types.ts';

type Authorize=(db:PoolClient)=>Promise<void>;
type HttpSession=Readonly<{ownerId:string;sessionId:string}>;

// The identity belongs to this authenticated HTTP invocation, never an input
// field, replay receipt, provider, or a persisted proposal. Copying a function
// or adding a property cannot supply session authority.
const sessions=new WeakMap<Authorize,HttpSession>();
export function withNextPublicationSession(authorize:Authorize,ownerId:string,sessionId:string):Authorize {
 if(typeof ownerId!=='string'||!ownerId.trim()||typeof sessionId!=='string'||!sessionId.trim())
  throw new HttpError(401,'AUTH_REQUIRED');
 const bound:Authorize=db=>authorize(db);
 sessions.set(bound,Object.freeze({ownerId,sessionId}));
 return Object.freeze(bound);
}

/** Optional for private non-HTTP callers. All public Next routes bind a
 * session. Call only in the terminal transaction after normal access,
 * workspace and claim locks, before publishing or disclosing a result. */
export function nextPublicationSessionGuard(authorize:Authorize,ownerId:string) {
 const scope=sessions.get(authorize);
 if(!scope)return undefined;
 if(scope.ownerId!==ownerId)throw new HttpError(401,'AUTH_REQUIRED');
 return (db:PoolClient,deadline?:number)=>requireCurrentOwnedPublicationSession(db,scope,deadline);
}

/** Terminal authorization for a server-authenticated session, on the same
 * owner transaction that will publish or disclose the result. The scope
 * must come from the HTTP session, never the request body or a receipt. */
export async function requireCurrentOwnedPublicationSession(db:PoolClient,scope:HttpSession,deadline?:number){
 // C10 may have a finite commit deadline. Require the authenticated session
 // to remain valid through that budget, not only this SQL statement.
 const remaining=deadline===undefined?0:Math.ceil(deadline-performance.now());
 if(!Number.isSafeInteger(remaining)||remaining<0)throw new HttpError(409,'ASSISTANT_TURN_DEADLINE');
 try{
  const proof=await db.query(`SELECT 1 FROM identity.auth_session s
   WHERE s.id=$1 AND s.user_id=$2 AND s.user_id=nullif(current_setting('app.user_id',true),'')
    AND s.expires_at>clock_timestamp()+$3::bigint*interval '1 millisecond'
   FOR SHARE OF s NOWAIT`,[scope.sessionId,scope.ownerId,remaining]);
  if(proof.rowCount!==1)throw new HttpError(401,'AUTH_REQUIRED');
 }catch(error){
  // A concurrent logout/rotation may own the row lock. Fail closed and roll
  // back; a lock error must not enter an alternate route or provider retry.
  if((error as {code?:string})?.code==='55P03')throw new HttpError(409,'AI_REQUEST_IN_PROGRESS');
  throw error;
 }
}
