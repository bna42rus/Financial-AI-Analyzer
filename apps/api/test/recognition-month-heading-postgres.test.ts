import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {monthlyExamples,shortenedMonthlyHeading,excludedMonthlyHeadings} from './recognition-month-heading-examples.ts';
registerStockFinancialScenarios('shared monthly cash roles in native household and loan scenarios',
 monthlyExamples.map(([text,owner,metric,value])=>[shortenedMonthlyHeading(text),owner,metric,value] as const),excludedMonthlyHeadings,39768);
