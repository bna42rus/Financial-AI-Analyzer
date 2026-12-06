/** The allowlist is intentionally narrow. Transport, stale context, access,
 * invariant and unknown programming errors remain atomic failures. */
export const compositionErrorCodes=['TASK_COMPOSITION_FACT_UNAVAILABLE','TASK_COMPOSITION_VALUE_INVALID','TASK_COMPOSITION_DEPENDENCY_FAILED','CALCULATOR_INPUT_INVALID','CALCULATOR_TAX_BANDS_INVALID','CALCULATOR_TAX_BANDS_INCOMPLETE','CALCULATOR_SCHEDULE_INVALID'] as const;
export type CompositionErrorCode=typeof compositionErrorCodes[number];
export function compositionDomainError(error:unknown):CompositionErrorCode|null{
 return error instanceof TypeError&&compositionErrorCodes.includes(error.message as CompositionErrorCode)&&error.message!=='TASK_COMPOSITION_DEPENDENCY_FAILED'?error.message as CompositionErrorCode:null;
}
export function compositionErrorText(code:CompositionErrorCode){
 if(code==='TASK_COMPOSITION_FACT_UNAVAILABLE')return 'Для расчёта не подтверждено необходимое значение из предыдущего раздела. Отсутствие данных не заменено нулём.';
 if(code==='TASK_COMPOSITION_DEPENDENCY_FAILED')return 'Не рассчитано: необходимый предыдущий раздел не завершён.';
 if(code==='TASK_COMPOSITION_VALUE_INVALID')return 'Полученное значение не подходит для условий этого расчёта. Уточните исходные данные.';
 return 'Условия этого расчёта несовместимы или выходят за допустимые пределы. Уточните параметры.';
}
