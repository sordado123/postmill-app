import { ResearchWorkspace } from '@postmill-ai/frontend/components/research/research-workspace';
export const metadata = { title: 'Inteligência e estratégia · Organicat' };
export default async function Page({searchParams}:{searchParams:Promise<{view?:string}>}){const query=await searchParams;return <ResearchWorkspace initialView={query.view}/>;}
