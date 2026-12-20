import type {Message} from '../../../packages/analyzer/src/types';
import {analyzerTaskMessageDisplay,hasRecognitionTranscriptDisplay} from './analyzer-task-reply';

/** Only the server's signed plain-text view, never legacy operation/detail controls. */
export function RecognitionPurchaseExtrema({message,workspace}:{message:Message;workspace:{generation:string;revision:string}}){
 if(!hasRecognitionTranscriptDisplay(message)||analyzerTaskMessageDisplay(message,workspace)!=='normal')
  return <p role="status">Этот отчёт недоступен. Для актуальных сумм выполните новый расчёт.</p>;
 return <p>{message.answer.text}</p>;
}
