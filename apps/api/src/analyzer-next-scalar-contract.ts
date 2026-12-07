import {explicitNewCompositionTask} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {compatibleSwitchRequest} from '../../../packages/analyzer/src/next/compatible-calculation.ts';
export function scalarContinuationContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const request=compatibleSwitchRequest(input.question),pending=input.context.pending;
 if(explicitNewCompositionTask(input.question)||pending?.kind==='composed_report'||!request&&!pending?.calculator&&pending?.kind!=='loan')return call;
 if(request?.target){
  return {...call,prompt:call.prompt+'\nЯвный переход между совместимыми расчётами. calculator='+request.target+'. Используй '+(pending?'answer с context.pending.handle и option=null':'continue с conditions=pin')+'. Передавай только новые условия после двоеточия. Для каждого поля цитируй полное условие (роль и значение), а не только число. Все цитаты вместе должны покрыть весь новый текст условий без пропусков и пересечений; одна общая цитата допустима для нескольких полей одного условия. Если есть другое действие или неподтверждённое ограничение, не выдавай неполный расчёт. Общие значения сервер перенесёт из проверенного источника. Не переносить результаты, не заполнять пропущенные суммы и ставки. Если пользователь не задал новое поле, оставь его неизвестным.'};
 }
 return {...call,prompt:call.prompt+'\nПри ответе на открытое уточнение используй прежний calculator и binding answer с context.pending.handle, option=null. missing — только ещё неизвестные условия; не повторяй известные поля и не сбрасывай их. Явное исправление указывает роль и новое значение; «не X, а Y» означает Y, только если X согласуется с прежним значением. Несколько альтернатив без выбора не являются подтверждением одного значения. Не подбирай произвольно роль для числа. Новый независимый расчёт не наследует условия прежнего. Если невозможно однозначно определить роль/значение, верни ambiguous, а не придуманный план.'};
}
