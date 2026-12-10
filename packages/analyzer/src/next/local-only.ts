const modelName=String.raw`(?:ИИ|нейросет(?:ь|и)|искусственн(?:ый|ого) интеллект(?:а)?|языков(?:ую|ой) модел(?:ь|и))`;
const noAiDirective=new RegExp(String.raw`(?:^|(?<=[\s,;:.!?]))(?:без (?:обращения к )?${modelName}|не +(?:используй(?:те)? +${modelName}|обращай(?:ся|тесь) +к +(?:ИИ|нейросети|языковой модели)))(?=$|[\s,;:.!?])`,'giu');

export function localOnlyQuestion(question:string):string|null{
 const visible=question.replace(/«[^»]*»|“[^”]*”|"[^"]*"|'[^']*'/gu,quote=>'#'.repeat(quote.length));
 const directives=[...visible.matchAll(noAiDirective)];
 if(!directives.length)return null;
 let text=question;
 for(const directive of directives.reverse())text=text.slice(0,directive.index)+text.slice(directive.index+directive[0].length);
 return text.replace(/^[\s,;:.!?]+|[\s,;:.!?]+$/gu,'').replace(/\s{2,}/gu,' ');
}
