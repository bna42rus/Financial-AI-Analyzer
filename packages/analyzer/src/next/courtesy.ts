/** Social replies are recognized only as complete utterances. No consent,
 * command, quotation or financial continuation is treated as small talk. */
import {foldSource} from './source-literals.ts';
export function courtesyText(question:string):string|null{
 const q=foldSource(question).replace(/[.!?…]+$/u,'').trim();
 if(/^(?:(?:большое|огромное|огромнейшее|сердечное) )?(?:спасибо|спс|благодарю(?: вас)?|спасиб(?:а|о большое))(?:[, ]+(?:все понятно|очень помогли|очень помог|за помощь|за ответ|за объяснение))?$/u.test(q)||
    /^(?:отлично|хорошо|супер|понятно|все понятно|понял|поняла)[, ]+спасибо$/u.test(q))return 'Пожалуйста! Если понадобится ещё расчёт или объяснение, обращайтесь.';
 if(/^(?:привет|приветствую|здравствуйте|здравствуй|добрый день|доброе утро|добрый вечер)$/u.test(q))return 'Здравствуйте! Чем могу помочь с вашими финансами?';
 if(/^(?:до свидания|до встречи|пока|всего доброго|хорошего дня|хорошего вечера)$/u.test(q))return 'Всего доброго!';
 return null;
}
