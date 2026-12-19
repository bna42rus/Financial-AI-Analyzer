import { factDisplay } from '../../../packages/analyzer/src/fact-display.ts';
import type { materializeRecognitionPlannedObligationList } from './analyzer-recognition-obligation-list-lineage.ts';

type Display=NonNullable<ReturnType<typeof materializeRecognitionPlannedObligationList>>['display'];
const kinds={income:'поступление',mandatory:'обязательный расход',discretionary:'необязательный расход',savings:'накопления'} as const;

/** Presentation only. Call on the fresh owner-authorized projection after
 * the final C10 commit fence (or the active-current replay fence). This text
 * must never be given to storage, model, diagnostic or legacy transcript
 * readers; it conveys saved terms, not debt, settlement or bank facts. */
export function renderRecognitionPlannedObligationList(display:Display){
  const header='Сохранённые условия обязательств. Это не банковские договоры и не сведения об оплате.';
  if(!display.rows.length)return header+'\nНет сохранённых записей в выбранной области.';
  return header+'\n'+display.rows.map(row=>{
    const recurrence=row.repeat==='once'?'разово':row.repeat==='days'?`интервал ${row.interval} дн., до ${row.endDate}`:
      `интервал ${row.interval} мес., до ${row.endDate}${row.dayRule==='end_of_month'?', в последний день месяца':''}`;
    return ['«'+row.label+'» — '+factDisplay(row.amountMinor,'money'),kinds[row.kind],`начало ${row.firstDate}`,recurrence,
      row.certainty==='confirmed'?'сохранено как подтверждённое условие':'условный план',row.enabled?'активно':'приостановлено'].join('; ');
  }).join('\n');
}
