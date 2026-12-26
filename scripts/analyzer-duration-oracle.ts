/** Versioned equivalent concept wording for one frozen predicate. Test logic
 * only; never supplied to an interpreter or used to select a runtime route. */
export function durationSensitivity(text:unknown){
 if(typeof text!=='string'||text.length>10000)return false;
 const folded=text.toLowerCase().replaceAll('ё','е');
 // A string containing “ставки” is not enough: bind the price of a bond to
 // variation in market rates/yield in a single affirmative explanatory clause.
 if(/(?:не|никак не)\s+(?:зависит|чувствительн|реагирует|показывает)|нечувствительн|безразличн/u.test(folded))return false;
 if(/при (?:росте|повышении) (?:ставок|доходности)[^.!?]{0,80}(?:цена|стоимость) (?:растет|повышается)/u.test(folded))return false;
 return folded.split(/[.!?;]+/u).some(s=>s.length<=600&&/(?:цен[ауы]|стоимост[ьи]) (?:этой )?облигации/u.test(s)
  &&/(?:чувствительн|реагир|изменяет|изменит|зависит)/u.test(s)
  &&/(?:изменени[яюией]|колебани[яюй]|рост[уе]|снижени[юеи]) (?:рыночных |процентных )*(?:ставок|ставки|доходности)/u.test(s));
}
