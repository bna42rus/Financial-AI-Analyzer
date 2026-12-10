/** Deterministic contract proof. The compiler independently re-reads the
 * exact question and authenticated history; no fabricated quotes or values. */
import {literalDepositContractDraft} from './advanced-deposit-close.ts';
import {calculatorDraft} from './calculation.ts';
import {foldSource} from './source-literals.ts';
import {localOnlyQuestion} from './local-only.ts';
import {explicitNewTaskBody} from './independent-composition.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent,Binding} from './intent.ts';
import type {State} from './tasks.ts';
export function localDepositContractProof(question:string,state:State){
 if(state.running)return null;
 const text=localOnlyQuestion(question)??question;
 const fresh=explicitNewTaskBody(text),source=fresh??text;
 const prior=/^(?:рассчитай|посчитай) досрочное закрытие (?:предыдущего|сохраненного) вклада по месячной модели:/u.test(foldSource(source));
 if(prior&&(fresh!==null||state.pending||state.failure||!state.active)||fresh===null&&state.pending)return null;
 const parsed=literalDepositContractDraft(source,state);
 if(!parsed||parsed.prior!==prior)return null;
 const parent=prior?state.active:null;
 const binding:Binding=parent?{mode:'reference',handle:parent,conditions:'pin'}:{mode:'new'};
 const intent:SimpleIntent={version:intentVersion,action:'calculate',binding,parameters:{calculator:parsed.kind,edits:[]},presentation:{format:'auto',detail:'normal'}};
 const resolved=calculatorDraft(intent.parameters,question,{kind:'calculation',calculator:parsed.kind,input:parsed.input});
 const missing:string[]=resolved.missing;
 return {input:resolved.input,draft:resolved.draft,missing,intent,parent};
}
