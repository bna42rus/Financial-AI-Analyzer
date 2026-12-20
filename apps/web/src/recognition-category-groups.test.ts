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
test('a reconciled zero gets an accessible empty table and an unverified zero falls back to text',()=>{
 const message=recognitionCategoryMessage(workspace);
 message.answer.categoryGroups={...message.answer.categoryGroups!,groups:[],totalMinor:'0',sourceCoverage:'reconciled'};
 const note='Сверено по выпискам известных счетов. Группы с нулевым итогом не показаны.';
 message.answer.analysis={...message.answer.analysis!,value:'0',sum:'0',count:0,notes:[note]};
 message.answer.text='Расходы по категориям по сохранённым операциям за период 2026-10-01 — 2026-10-31 включительно. Итог по сверенным выпискам: 0,00 ₽. '+note;
 const verified=render(message);
 expect(verified).toContain('<table');
 expect(verified).toContain('Нет категорий с ненулевой суммой.');
 expect(verified).toContain('Итог по сверенным выпискам');
 expect(verified.match(/Итог по сверенным выпискам/g)).toHaveLength(1);
 message.answer.categoryGroups={...message.answer.categoryGroups,sourceCoverage:'unverified'};
 message.answer.text='Расчёт недоступен.';
 expect(render(message)).not.toContain('<table');
 expect(render(message)).not.toContain('0,00');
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

test('merchant dimension is a separate read-only table; dual/incorrect keys cannot silently become categories',()=>{
 const m=recognitionCategoryMessage(workspace);
 m.answer.merchantGroups={...m.answer.categoryGroups!,version:'cashneuro-merchant-ledger-display/1'};
 m.answer.query={...m.answer.query!,grouping:'merchant'};
 m.answer.text='Расчёт по сохранённым названиям продавцов.';
 expect(render(m)).not.toContain('<table');
 delete m.answer.categoryGroups;
 const markup=render(m);expect(markup).toContain('<caption>Расходы по продавцам</caption>');
 expect(markup).toContain('<th scope="col">Продавец</th>');expect(markup).not.toContain('Категория');
 expect(markup).not.toMatch(/<button|<a[ >]/u);expect(markup).toContain(m.answer.text);
 m.answer.query={...m.answer.query!,grouping:'category'};expect(render(m)).not.toContain('<table');
});


test('a signed grouped period follow-up keeps updated values and an added warning without repeating the table',()=>{
 const m=recognitionCategoryMessage(workspace);
 const closed='Расходы по категориям по сохранённым операциям за период 2026-10-01 — 2026-10-31 включительно.';
 const halfOpen='Расходы по категориям за период с 2026-10-01 до 2026-11-01 (не включая).';
 const warning='Дополнительная оговорка источника.';
 expect(m.answer.text).toContain(closed);
 m.answer.followUp=true;
 m.answer.categoryGroups={...m.answer.categoryGroups!,sourceCoverage:'partial'};
 m.answer.text=m.answer.text.replace(closed,halfOpen)+' '+warning;
 const markup=render(m);
 expect(markup).toContain('<time dateTime="2026-10-31">31.10.2026</time>');
 expect(markup.match(/Продукты/g)).toHaveLength(1);
 expect(markup.match(/Итог по известным операциям/g)).toHaveLength(1);
 expect(markup.match(/Полнота выписок в часовом поясе профиля не подтверждена\./g)).toHaveLength(1);
 expect(markup).not.toContain('Итог по сверенным выпискам');
 expect(markup).not.toContain(halfOpen);
 expect(markup).toContain(warning);
 // An unexplained window mismatch or a non-follow-up is not an exact duplicate.
 m.answer.followUp=false;
 expect(render(m)).toContain(halfOpen);
 m.answer.followUp=true;
 m.answer.text=m.answer.text.replace('до 2026-11-01','до 2026-11-02');
 expect(render(m)).toContain('до 2026-11-02');
});
