import Link from 'next/link';
import { ORGANICAT } from '@postmill-ai/helpers/branding';
import { TRIAL_DAYS } from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/pricing';
import { getT } from '@postmill-ai/react/translation/get.translation.service.backend';

export const dynamic = 'force-dynamic';
import { ReactNode } from 'react';
import loadDynamic from 'next/dynamic';
import { Logo } from '@postmill-ai/frontend/components/new-layout/logo';
import { Wordmark } from '@postmill-ai/frontend/components/new-layout/wordmark';
import {
  funnelBCard,
  funnelBPage,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';
const ReturnUrlComponent = loadDynamic(() => import('./return.url.component'));
const SignupPlanComponent = loadDynamic(
  () => import('./signup.plan.component'),
);

// Organicat (modelo B funnel): the five fronts of the product, pt-BR, no
// credential/key talk — connecting a channel is a guided OAuth flow.
const organicatFeatures = [
  'Criar: posts, vídeos e legendas com a voz da sua marca',
  'Piloto automático: a rotina roda dentro dos limites que você aprova',
  'Calendário: tudo agendado e visível num lugar só',
  'Resultados: acompanhe o que cada canal entrega',
  'Canais: conecte suas contas em poucos cliques, sem chaves nem token',
];

const features = [
  {
    key: 'auth_feature_channels',
    text: '45+ social & chat channels, one composer',
  },
  {
    key: 'auth_feature_ai_content',
    text: 'AI writer & design studio — on your own keys',
  },
  {
    key: 'auth_feature_calendar',
    text: 'Visual calendar, timezone-aware scheduling',
  },
  {
    key: 'auth_feature_inbox',
    text: 'Daily analytics snapshots & a prioritized reply inbox',
  },
];

export default async function AuthLayout({
  children,
}: {
  children: ReactNode;
}) {
  const t = await getT();
  const featureTexts = ORGANICAT
    ? organicatFeatures
    : features.map((feature) => t(feature.key, feature.text));

  return (
    <div
      style={funnelBVars}
      className={`${funnelBPage} relative flex flex-1 gap-[16px] min-h-screen w-screen p-[16px] mobile:p-[12px]`}
    >
      {ORGANICAT && (
        <Link
          href="/conheca"
          className="absolute top-[28px] end-[32px] z-10 rounded-full border border-[#c9d4c9] bg-white px-[16px] py-[8px] text-[13px] font-[600] text-[#2e7d40] hover:bg-[#e6f3e8] mobile:top-[20px] mobile:end-[20px]"
        >
          Conheça a Organicat
        </Link>
      )}
      <ReturnUrlComponent />
      <SignupPlanComponent />
      <div
        className={`${funnelBCard} flex flex-col flex-1 lg:w-[600px] lg:flex-none px-[20px] py-[40px]`}
      >
        <div className="w-full max-w-[440px] mx-auto justify-center gap-[20px] h-full flex flex-col">
          <div className="flex items-center gap-[10px]">
            <Logo size={28} className="" />
            <Wordmark className="text-[#17201a]" />
          </div>
          <div className="flex">{children}</div>
        </div>
      </div>
      <div className="flex-1 hidden lg:flex flex-col items-center justify-center rounded-[16px] border border-[#e3e8e3] bg-[#e6f3e8]">
        <div className="flex flex-col items-center gap-[32px] max-w-[460px] px-[40px]">
          <div className="flex flex-col items-center gap-[16px]">
            <div className="flex items-center gap-[12px]">
              <Logo size={40} className="" />
              <Wordmark height={32} className="text-[#17201a]" />
            </div>
            <h1 className="text-[28px] font-[700] text-[#17201a] text-center leading-tight">
              {ORGANICAT
                ? 'Crie, agende e acompanhe seu conteúdo.'
                : t('auth_tagline', 'Create. Post. Track. Engage.')}
            </h1>
            {ORGANICAT && (
              <span className="rounded-full bg-white px-[14px] py-[6px] text-[13px] font-[600] text-[#2e7d40]">
                {TRIAL_DAYS} dias grátis, sem cartão
              </span>
            )}
          </div>
          <div className="flex flex-col gap-[14px] w-full">
            {featureTexts.map((text) => (
              <div
                key={text}
                className="flex items-center gap-[12px] rounded-[16px] bg-white/70 px-[16px] py-[12px] text-[15px] text-[#17201a]"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="shrink-0 text-[#3d9a50]"
                >
                  <circle cx="12" cy="12" r="10" fill="currentColor" />
                  <path
                    d="M8 12l3 3 5-5"
                    stroke="#fff"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
