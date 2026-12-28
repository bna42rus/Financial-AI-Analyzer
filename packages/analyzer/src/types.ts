import type {ReportResult} from './report.ts';
import type {FinancialSourcesResult} from './financial-sources.ts';
import type {AnalysisResult} from './analysis.ts';
import type {AssistantProposal} from './assistant-changes.ts';
import type {CalculatorResult} from './calculators.ts';
import type {ActionTool} from './actions.ts';
import type {Query} from './registry.ts';
import type {Widget,WidgetResult} from '../../finance-core/src/overview.ts';
export type Quota={available:boolean;limit:number|null;used:number;remaining:number|null;periodStart:string|null;resetAt:string|null;warning:80|95|100|null;reserved?:number};
/** Verified aggregate display. No internal IDs, selection filters, actions or
 * inputs which can be turned into another financial calculation. */
export type RecognitionCategoryGroups=Readonly<{
 version:'cashneuro-category-ledger-display/1';metric:'income'|'expenses';unit:'RUB';totalMinor:string;
 groups:readonly Readonly<{label:string;amountMinor:string}>[];
 coverageBasis:'declared_source_dates';sourceCoverage:'unverified'|'partial'|'reconciled';
}>;
export type RecognitionMerchantGroups=Omit<RecognitionCategoryGroups,'version'>&Readonly<{version:'cashneuro-merchant-ledger-display/1'}>;
export type RecognitionPurchaseList=Readonly<{version:'cashneuro-recognition-purchase-list/1';
 rows:readonly Readonly<{day:string;purchaseMinor:string;expenseMinor:string}>[];count:number;totalMinor:string}>;
export type RecognitionPurchaseExtrema=Readonly<{version:'cashneuro-purchase-extrema/1';statistic:'min'|'max';matchCount:number;
 rows:readonly Readonly<{day:string;label:string;amountMinor:string}>[]}>;
export const recognitionStructuredCatalogueAnswerVersion='cashneuro-recognition-structured-catalogue-proposal/1' as const;
export type RecognitionStructuredCatalogueAnswerMarker=Readonly<{version:typeof recognitionStructuredCatalogueAnswerVersion;mode:'preview_only'}>;
export type Answer={advice?:import('./agent/answer.ts').AgentAdvice;clarificationDraft?:{question:string;quote:string|null};
  entityChoices?:{label:string;reply:string}[];recognitionStructuredPreview?:RecognitionStructuredCatalogueAnswerMarker;purchaseExtrema?:RecognitionPurchaseExtrema;merchantGroups?:RecognitionMerchantGroups;purchaseList?:RecognitionPurchaseList;categoryGroups?:RecognitionCategoryGroups;presentation?:import('./next/intent.ts').Presentation;report?:ReportResult;sources?:FinancialSourcesResult;notice?:{kind:'error'|'clarification';code:string};analysis?:AnalysisResult;proposal?:AssistantProposal;calculation?:CalculatorResult;text:string;mode:'deterministic'|'test_adapter'|'ai'|'unavailable'|'clarification'|'redirect';registryVersion:string;query?:Query;result?:WidgetResult;widget?:Widget;generation?:string;revision?:string;accountCount?:number;actionOperationCount?:number;periodFromQuestion?:boolean;followUp?:boolean;computedAt?:string;timezone?:string;provider?:{id:string;model:string;version:string};};
export type Message={id:string;question:string;answer:Answer;createdAt:string;actionId:string|null;outcome?:{status:string;undone?:boolean;tool?:ActionTool;confirmation?:boolean;result?:{status:string;actionId:string}}};
export type Chat={matches?:boolean;id:string;chatEpoch?:string;title:string;pinned:boolean;createdAt:string;modifiedAt:string;messages:Message[]};
export type PendingTask={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
export type AnalyzerState={chats:Chat[];quota:Quota;providerAvailable:boolean;registryVersion:string;taskProtocol?:string;pendingTasks?:PendingTask[]};

