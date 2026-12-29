'use client';
import React from 'react';
import Link from 'next/link';
export const LockIcon=()=>(<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>);
/** Cadeado + upsell: recurso visível, clique explica o plano (sem esconder). */
export const PlanLock:React.FC<{feature:string;plan:string;description?:string}>=({feature,plan,description})=>(
 <div className="max-w-[640px] mx-auto my-[40px] rounded-[16px] border border-[#e3e8e3] bg-white p-[28px] text-center shadow-sm">
  <div className="mx-auto mb-[14px] flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[#e6f3e8] text-[#2e7d40]"><LockIcon/></div>
  <h2 className="text-[22px] font-[700] text-[#17201a]">{feature} está no plano {plan}</h2>
  <p className="mt-[8px] text-[14px] leading-relaxed text-[#5c6a60]">{description||'Faça upgrade para liberar este recurso. Seus dados e canais continuam como estão.'}</p>
  <Link href="/billing" className="mt-[18px] inline-flex min-h-[44px] items-center rounded-[10px] bg-[#2e9e4f] px-[20px] text-[15px] font-[600] text-white">Ver planos e fazer upgrade</Link>
 </div>);
/** Fim do beco: sem marca, setup guiado no lugar (sem redirect silencioso). */
export const GuidedBrandSetup:React.FC<{feature:string}>=({feature})=>(
 <div className="max-w-[640px] mx-auto my-[40px] rounded-[16px] border border-[#e3e8e3] bg-white p-[28px] shadow-sm">
  <h2 className="text-[22px] font-[700] text-[#17201a]">Falta 1 passo para usar {feature}</h2>
  <ol className="mt-[14px] list-decimal ps-[20px] text-[14px] leading-[1.9] text-[#5c6a60]">
   <li>Crie sua marca (nome e segmento, leva 1 minuto).</li>
   <li>Conecte seus canais, se ainda não conectou.</li>
   <li>Volte aqui — {feature} já abre configurado para a sua marca.</li>
  </ol>
  <div className="mt-[18px] flex flex-wrap gap-[10px]">
   <Link href="/brands" className="inline-flex min-h-[44px] items-center rounded-[10px] bg-[#2e9e4f] px-[20px] text-[15px] font-[600] text-white">Criar minha marca</Link>
   <Link href="/settings/channels" className="inline-flex min-h-[44px] items-center rounded-[10px] border border-[#e3e8e3] px-[20px] text-[15px] font-[600] text-[#17201a]">Conectar canais</Link>
  </div>
 </div>);
