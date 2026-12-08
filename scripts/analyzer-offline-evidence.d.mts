import type {AcceptanceFixture} from './analyzer-acceptance-fixture.ts';
export function verifyOfflineAcceptanceEvidence(fixtures:readonly AcceptanceFixture[],report:unknown,commit:string):{commit:string;planned:number;status:'PUBLIC_SYNTHETIC_OFFLINE_PASS';paidCalls:0};
