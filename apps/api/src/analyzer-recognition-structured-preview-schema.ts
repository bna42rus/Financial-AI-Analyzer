import type {PoolClient} from 'pg';
import schema from '../../../packages/database/src/recognition-structured-preview-schema.json' with {type:'json'};
/** Fail before proposal visibility or the native preview journal if the
 * exact privacy retirement guards are absent/partially installed. */
export async function recognitionStructuredPreviewSchemaReady(db:PoolClient){
 return (await db.query<{ready:boolean}>(schema.ready.join('\n'))).rows[0]?.ready===true;
}
