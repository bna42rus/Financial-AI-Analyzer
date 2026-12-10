/** Reproduce complete local decision from the authenticated turn text. */
import {explicitFinancialDecision} from './explicit-financial-decisions.ts';
import {literalExplicitDecisionInput} from './explicit-decision-calculator.ts';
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
 const parsed=explicitFinancialDecision(fresh??text);
 if(!parsed)return null;
 const input=literalExplicitDecisionInput(parsed);if(!input)return null;
 const {kind,...values}=input;
 const intent:SimpleIntent={version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:kind,edits:[]},presentation:{format:'auto',detail:'normal'}};
 const resolved=calculatorDraft(intent.parameters,question,{kind:'calculation',calculator:kind,input:values});
 return resolved.input?{input:resolved.input,intent}:null;
}
