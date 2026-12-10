import {foldSource} from './source-literals.ts';

// Fixed days of the week, independent of public holidays.
export const workweek=[1,2,3,4,5];
export const weekend=[0,6];

export function weekdayLabel(days:readonly number[]){
 const sorted=[...days].sort((a,b)=>a-b).join(',');
 if(sorted===workweek.join(','))return 'Будни';
 if(sorted===weekend.join(','))return 'Выходные';
 return null;
}

export function hasWeekdaySource(days:readonly number[],question:string){
 const label=weekdayLabel(days),source=foldSource(question);
 return label==='Будни'?/(?:^|[^\p{L}])(?:в будни|будням|будние дни)(?!\p{L})/u.test(source):
  label==='Выходные'&&/(?:^|[^\p{L}])(?:в выходные|выходным|выходные дни)(?!\p{L})/u.test(source);
}

const singleDays=['воскресеньям','понедельникам','вторникам','средам','четвергам','пятницам','субботам'];
export function singleWeekday(phrase:string):number|null{
 const match=/^по (\p{L}+)$/u.exec(foldSource(phrase));
 const index=match?singleDays.indexOf(match[1]!):-1;
 return index<0?null:index;
}
