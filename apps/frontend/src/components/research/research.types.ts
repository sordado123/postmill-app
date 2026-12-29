export interface Source {
 id:string;name:string;kind:string;url:string|null;rights:string;permissionNote:string;authorized:boolean;enabled:boolean;permissionExpiresAt:string|null;feeCents:number|null;costNote:string;revision:number;usable:boolean;lastErrorCode:string|null;lastCollectedAt:string|null;
}
export interface Observation {
 id:string;sourceId:string;title:string;externalId:string;url:string|null;topic:string;author:string;format:string;evidenceText:string;publishedAt:string|null;measuredAt:string;windowHours:number;views:number|null;durationSeconds:number|null;usable:boolean;
 comparison:{comparable:boolean;reason:string;sampleSize:number;median:number|null;multiplier:number|null};
}
export interface Idea {
 id:string;title:string;topic:string;hook:string;angle:string;pillar:string;observationIds:string[];status:string;revision:number;analysis:Record<string,any>;stale:boolean;sourcesAvailable:boolean;
}
export interface Settings {
 pillars:string[];goal:string;metric:string;target:number|null;seasonality:string;events:Array<{date:string;title:string}>;localTime:string;weeklyBudgetCents:number|null;estimatedPieceCostCents:number|null;strictBudget:boolean;campaignId:string|null;
}
export interface Slot {
 id:string;localDate:string;plannedAt:string;title:string;hypothesis:string;pillar:string;goal:string;observationIds:string[];estimatedCostCents:number|null;costStatus:string;campaignId:string|null;status:string;origin:string;pinned:boolean;revision:number;stale:boolean;sourcesAvailable:boolean;
}
export interface ResearchData {
 sources:Source[];observations:Observation[];ideas:Idea[];strategy:{revision:number;settings:Settings};slots:Slot[];timezone:string;
 summary:{formats:Record<string,number>;topics:Record<string,number>;frequency:Record<string,number>;referenceCount:number;coverage:string;sampleLimit:number};
}
export type Run=(path:string,method:'POST'|'PUT',body?:unknown)=>Promise<unknown>;
export const money=(value:number|null|undefined)=>value==null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value/100);
export const decimal=(value:number|null|undefined)=>value==null?'':(value/100).toFixed(2).replace('.',',');
export { parseMoneyCents as cents } from '@postmill-ai/helpers/organicat/money-input';
