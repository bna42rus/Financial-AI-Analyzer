import {expressionDraft} from './financial-expression.ts';
import {extendedDecisionDraft} from './extended-financial-decisions.ts';
/** Reproduce complete local decision from the authenticated turn text. */
import {explicitFinancialDecision} from './explicit-financial-decisions.ts';
import {literalExplicitDecisionInput,partialExplicitDecisionInput} from './explicit-decision-calculator.ts';
import {calculatorDraft} from './calculation.ts';
import {localOnlyQuestion} from './local-only.ts';
import {explicitNewTaskBody} from './independent-composition.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {State} from './tasks.ts';
export function localExplicitDecisionProof(question:string,state:State){
 if(state.running)return null;
 const text=localOnlyQuestion(question)??question,fresh=explicitNewTaskBody(text);
 if(fresh===null&&state.pending)return null;
 const parsed=explicitFinancialDecision(fresh??text),complete=parsed?literalExplicitDecisionInput(parsed):null;
 const partial=complete?null:partialExplicitDecisionInput(fresh??text)??extendedDecisionDraft(fresh??text)??expressionDraft(fresh??text);
 if(!complete&&!partial&&parsed?.kind==='missing'&&parsed.subject==='allocation'){
  const intent:SimpleIntent={version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:'salary_allocation',edits:[]},presentation:{format:'auto',detail:'normal'}};
  const resolved=calculatorDraft(intent.parameters,question);const missing:string[]=resolved.missing;return {input:resolved.input,draft:resolved.draft,missing,intent};
 }
 if(!complete&&!partial)return null;
 const {kind,...values}=complete??{kind:partial!.kind,...partial!.values};
 const intent:SimpleIntent={version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:kind,edits:[]},presentation:{format:'auto',detail:'normal'}};
 const resolved=calculatorDraft(intent.parameters,question,{kind:'calculation',calculator:kind,input:values});
 const missing:string[]=resolved.missing;return {input:resolved.input,draft:resolved.draft,missing,intent};
}
