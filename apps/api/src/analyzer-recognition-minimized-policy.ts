/** Immutable, buffer-free, separately authorized C04/C07 wire. These pins do not authorize a model. */
import {createHash} from 'node:crypto';
const h=(s:string)=>createHash('sha256').update(s).digest('hex');
export const minimizedPrompt='Прочтите обезличенный запрос. Верните только JSON {"version":"role-links/1","operation":"<один кандидат>","relation":"<условие из запроса>","bindings":{"<роль>":"<ссылка>"}}. Свяжите каждую роль ровно с одним указанным аргументом. Не меняйте отрицание, единицы, порядок и условия. Не вычисляйте, не придумывайте значений. Если смысл не доказан, верните {}.';
export const minimizedProtocol='cashneuro-minimized-proposal-http/1',minimizedReply='role-links/1';
export const minimizedPolicy=Object.freeze({profile:'operator-minimized-stated-proposal/1',phase:'interpret_current_redacted_roles_only',disclosure:'closed_rewritten_ru_named_cells_no_values_or_original/1',
 protocol:minimizedProtocol,promptHash:h(minimizedPrompt),reply:minimizedReply,schemaHash:h('role-links/1:closed{version,operation,relation,bindings:closed<registered_role,unique_present_slot>}'),
 counter:'current_operator_certified_wire_bytes/1',relation:'explicit_refinance_upfront_cost_scenario/1',maxCalls:1,source:'fresh_user_stated_only',fallback:'no_raw_no_retry'} as const);
