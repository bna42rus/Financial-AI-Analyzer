import {test,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {RecognitionStructuredPreview,isCurrentStructuredPreview} from './RecognitionStructuredPreview';
import {recognitionStructuredCatalogueAnswerVersion,type Message} from '../../../packages/analyzer/src/types';
const workspace={generation:'40000000-0000-4000-8000-000000000001',revision:'15'};
const marker={version:recognitionStructuredCatalogueAnswerVersion,mode:'preview_only' as const};
const message={id:'40000000-0000-4000-8000-000000000002',question:'Переименовать счёт',createdAt:'2026-12-01T10:00:00.000Z',actionId:null,
 answer:{mode:'deterministic',text:'Предложение',registryVersion:'test',...workspace,recognitionStructuredPreview:marker,
  proposal:{version:'cashneuro-change-proposal/1',sourceAnswerId:null,title:'Изменить счёт',description:['Название: Рабочий'],intent:{kind:'account',id:'40000000-0000-4000-8000-000000000003',patch:{name:'Рабочий'}}}},
 recognitionDisplay:{kind:'current_verified',generation:workspace.generation,observedRevision:workspace.revision}} satisfies Message&{recognitionDisplay:Record<string,string>};
test('structured C10 displays only a current verified native preview; no Apply/confirmation control',()=>{
 expect(isCurrentStructuredPreview(message,workspace,true)).toBe(true);
 const render=(m=message,w=workspace,fresh=true)=>renderToStaticMarkup(createElement(RecognitionStructuredPreview,{message:m,workspace:w,verifiedReload:fresh,disabled:false}));
 const html=render();expect(html).toContain('Проверить последствия');expect(html).toContain('применение недоступно');expect(html).not.toContain('>Применить<');expect(html).not.toContain('Подтвердить');
 expect(render(message,{...workspace,revision:'16'})).not.toContain('Проверить последствия');expect(render(message,workspace,false)).not.toContain('Рабочий');
 expect(isCurrentStructuredPreview({...message,actionId:'fake'},workspace,true)).toBe(false);
 expect(isCurrentStructuredPreview({...message,answer:{...message.answer,recognitionStructuredPreview:undefined}},workspace,true)).toBe(false);
 expect(isCurrentStructuredPreview({...message,recognitionDisplay:undefined} as Message,workspace,true)).toBe(false);
});
