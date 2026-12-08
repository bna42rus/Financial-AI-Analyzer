import type {AcceptanceFixture} from './analyzer-acceptance-fixture.ts';
export function buildGeneratedHoldout(seed:Buffer):{fixtures:Omit<AcceptanceFixture,'sha256'>[];families:Record<string,number>;scenarios:number;turns:number};
