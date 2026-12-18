import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,test} from 'vitest';
import type {Message} from '../../../packages/analyzer/src/types';
import {recognitionCategoryMessage} from '../test/recognition-category-message';
import {RecognitionCategoryGroups} from './RecognitionCategoryGroups';

const workspace={generation:'test-workspace',revision:'2'};
const render=(message:Message,basis=workspace)=>renderToStaticMarkup(createElement(RecognitionCategoryGroups,{message,workspace:basis}));
test('verified category display replaces the redundant narrative and retains dates, total and coverage once',()=>{
 const message=recognitionCategoryMessage(workspace),attached='Возврат отнесён к выбранному периоду.';
 message.answer.text+=' '+attached;
 const html=render(message);
 expect(html).toContain('<caption>Расходы по категориям</caption>');
 expect(html).toContain('<time dateTime="2026-10-01">01.10.2026</time>');
 expect(html).toContain('<th scope="row">Возвраты</th>');
 expect(html).toMatch(/−500,00\s₽/u);
 expect(html).toContain('Итог по известным операциям');
 expect(html).toContain('Полнота выписок в часовом поясе профиля не подтверждена.');
 expect(html).toContain(attached);
 expect(html.match(/Продукты/g)).toHaveLength(1);
 expect(html).not.toMatch(/<button|<a[ >]|<svg|00000000-0000/u);
});
test('new unrelated signed explanatory text is preserved; malformed projection uses only its text',()=>{
 const m=recognitionCategoryMessage(workspace);
 m.answer.text='Неожиданное, но подписанное пояснение. '+m.answer.text;
 expect(render(m)).toContain('Неожиданное, но подписанное пояснение.');
 const unsafe=structuredClone(m);
 Object.assign(unsafe.answer.categoryGroups!.groups[0]!,{categoryId:'private-id'});
 const rendered=render(unsafe);
 expect(rendered).not.toContain('<table');
 expect(rendered).toContain('Неожиданное, но подписанное пояснение.');
 expect(rendered).not.toContain('private-id');
 // A sum mismatch is never silently rebuilt as a displayed total.
 Object.assign(m.answer.categoryGroups!,{totalMinor:'1'});
 expect(render(m)).not.toContain('<table');
 const unavailable=recognitionCategoryMessage(workspace);
 unavailable.answer.mode='unavailable';
 unavailable.answer.text='Расчёт недоступен.';
 expect(render(unavailable)).not.toContain('<table');
 expect(render(unavailable)).toContain('Расчёт недоступен.');
});
test('stale or unmarked category payload cannot produce a current display or leak narrative amounts',()=>{
 const m=recognitionCategoryMessage(workspace);
 const {recognitionDisplay:_,...legacy}=m;
 for(const html of [render(legacy),render(m,{...workspace,revision:'3'}),
  render({...m,actionId:'unauthorized-action'}),render({...m,recognitionDisplay:{...m.recognitionDisplay,kind:'historical_read_only'}} as Message)]){
  expect(html).not.toContain('<table');
  expect(html).not.toContain('Продукты');
  expect(html).toContain('Этот отчёт недоступен');
 }
});
