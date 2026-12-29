import Link from 'next/link';
import {
  pricing,
  PLAN_DISPLAY_NAMES,
  TRIAL_DAYS,
} from '@postmill-ai/nestjs-libraries/database/prisma/subscriptions/pricing';
import {
  PRODUCT_NAME,
  PRODUCT_DESCRIPTION,
  SOURCE_URL,
} from '@postmill-ai/helpers/branding';
import { Wordmark } from '@postmill-ai/frontend/components/new-layout/wordmark';
import { PublicPtBrLocale } from '@postmill-ai/frontend/components/layout/public-pt-br-locale';
import {
  funnelBCard,
  funnelBPage,
  funnelBPillPrimary,
  funnelBPillSecondary,
  funnelBVars,
} from '@postmill-ai/frontend/components/organicat/funnel-b';

const siteUrl = (() => {
  try {
    return new URL(process.env.FRONTEND_URL || '');
  } catch {
    return undefined;
  }
})();
export const metadata = {
  title: PRODUCT_NAME + ' · Sua operação de conteúdo',
  description: PRODUCT_DESCRIPTION,
  ...(siteUrl
    ? {
        metadataBase: siteUrl,
        alternates: { canonical: '/conheca' },
        openGraph: {
          title: PRODUCT_NAME + ' · Sua operação de conteúdo',
          description: PRODUCT_DESCRIPTION,
          url: '/conheca',
          type: 'website' as const,
          locale: 'pt_BR',
        },
      }
    : {}),
};
const money = (value: number) =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value);
const faq = [
  [
    'Preciso conectar IA?',
    'Não. Você pode criar rascunhos, editar, organizar a agenda e operar manualmente. Para gerar conteúdo com IA, conecte uma chave própria da organização.',
  ],
  [
    'A mensalidade inclui gastos de IA?',
    'Não. O uso de IA é pago diretamente ao provedor escolhido. A Organicat não vende créditos de geração. Custos conhecidos aparecem como estimativas.',
  ],
  [
    'Como funciona a avaliação?',
    'São ' +
      TRIAL_DAYS +
      ' dias sem cartão. Ao terminar, sem assinatura ativa, a organização fica em somente leitura e deixa de publicar. Os dados são preservados.',
  ],
  [
    'Posso operar várias marcas?',
    'Sim. Você pode organizar marcas, suas vozes, produtos e materiais conforme os recursos e limites do plano. Cada organização mantém seus próprios membros e credenciais.',
  ],
  [
    'Todos os canais têm os mesmos recursos?',
    'Não. Conexão, formatos, métricas e publicação dependem das permissões e capacidades de cada rede. Uma conexão com sucesso não garante todos os formatos.',
  ],
  [
    'O piloto automático já está disponível?',
    'Sim, nas abas de cada marca: você simula, autoriza limites e acompanha ou interrompe cada etapa. A operação só executa dentro das autorizações que você conceder.',
  ],
];

// The five fronts of the product (modelo B funnel). Descriptive copy only —
// no invented metrics, counts, or testimonials.
const features = [
  {
    tag: 'Criar',
    color: '#ef5b8f',
    title: 'Crie com a voz da sua marca',
    text: 'Posts, vídeos e legendas a partir da memória da marca: voz, público, produtos e referências num lugar só. Tudo editável antes de publicar.',
  },
  {
    tag: 'Piloto automático',
    color: '#3d9a50',
    title: 'A rotina roda dentro dos seus limites',
    text: 'Simule, autorize limites e acompanhe ou interrompa cada etapa. O piloto só executa o que você aprovou — disponível a partir do plano Profissional.',
  },
  {
    tag: 'Calendário',
    color: '#3b82d6',
    title: 'Tudo agendado, visível de relance',
    text: 'Veja o mês inteiro por canal, arraste para reagendar e organize a colaboração da equipe conforme o plano.',
  },
  {
    tag: 'Resultados',
    color: '#f07f2e',
    title: 'Acompanhe o que cada canal entrega',
    text: 'Desempenho das publicações e da operação reunidos para você decidir o próximo passo com dados da sua própria conta.',
  },
  {
    tag: 'Canais',
    color: '#2e7d40',
    title: 'Conecte suas contas sem complicação',
    text: 'Conectar, autorizar e escolher a conta: o login é guiado pela própria rede social, sem chaves e sem token para copiar.',
  },
];

const Check = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    className="mt-[2px] shrink-0 text-[#3d9a50]"
    aria-hidden="true"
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
);

export default function Page() {
  return (
    <main
      id="conteudo"
      style={funnelBVars}
      className={`${funnelBPage} min-h-screen`}
    >
      <PublicPtBrLocale />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:p-[12px]">
        Ir ao conteúdo
      </a>
      <div className="max-w-[1200px] mx-auto px-[32px] mobile:px-[20px]">
        <header className="flex items-center justify-between gap-[16px] flex-wrap py-[20px]">
          <Link href="/conheca" aria-label={PRODUCT_NAME}>
            <Wordmark height={28} className="text-[#17201a]" />
          </Link>
          <nav
            aria-label="Navegação pública"
            className="flex items-center gap-[8px] flex-wrap"
          >
            <a
              href="#recursos"
              className="rounded-full px-[14px] py-[8px] text-[14px] font-[600] text-[#5c6a60] hover:bg-white hover:text-[#17201a]"
            >
              Recursos
            </a>
            <a
              href="#planos"
              className="rounded-full px-[14px] py-[8px] text-[14px] font-[600] text-[#5c6a60] hover:bg-white hover:text-[#17201a]"
            >
              Planos
            </a>
            <a
              href="#duvidas"
              className="rounded-full px-[14px] py-[8px] text-[14px] font-[600] text-[#5c6a60] hover:bg-white hover:text-[#17201a]"
            >
              Dúvidas
            </a>
            <Link
              href="/auth/login"
              className={
                funnelBPillSecondary + ' py-[9px]! px-[20px]! text-[14px]'
              }
            >
              Entrar
            </Link>
            <Link
              href="/auth"
              className={
                funnelBPillPrimary + ' py-[10px]! px-[20px]! text-[14px]'
              }
            >
              Começar grátis
            </Link>
          </nav>
        </header>

        <section className="grid grid-cols-2 tablet:grid-cols-1 items-center gap-[48px] py-[64px] mobile:py-[36px]">
          <div>
            <span className="inline-flex rounded-full bg-[#e6f3e8] px-[14px] py-[6px] text-[13px] font-[600] text-[#2e7d40]">
              {TRIAL_DAYS} dias grátis · sem cartão
            </span>
            <h1 className="text-[52px] mobile:text-[36px] leading-[1.08] tracking-[-0.5px] font-[700] text-[#17201a] mt-[20px]">
              Sua operação orgânica, do briefing ao calendário.
            </h1>
            <p className="text-[19px] leading-[1.55] text-[#5c6a60] mt-[20px] max-w-[540px]">
              Reúna marcas, produtos, materiais e canais. Crie com seu time,
              revise, agende e acompanhe a rotina de conteúdo — com piloto
              automático quando você quiser delegar.
            </p>
            <div className="flex flex-wrap gap-[12px] mt-[32px]">
              <Link href="/auth" className={funnelBPillPrimary}>
                Criar conta grátis
              </Link>
              <a href="#planos" className={funnelBPillSecondary}>
                Ver planos
              </a>
            </div>
            <p className="text-[13px] text-[#8a978d] mt-[16px]">
              Sem promessa de viralização ou resultado garantido.
            </p>
          </div>

          {/* Illustrative product preview (no real account data). */}
          <div aria-hidden="true" className="flex flex-col gap-[16px]">
            <div className={`${funnelBCard} p-[20px]`}>
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-[700] text-[#17201a]">
                  Calendário
                </span>
                <span className="rounded-full bg-[#e6f3e8] px-[10px] py-[4px] text-[12px] font-[600] text-[#2e7d40]">
                  Semana
                </span>
              </div>
              <div className="grid grid-cols-4 gap-[10px] mt-[16px]">
                {[
                  [
                    'Seg',
                    'Instagram',
                    'linear-gradient(90deg,#7b5cd6,#d65aa0)',
                  ],
                  ['Ter', 'TikTok', '#16181d'],
                  ['Qua', 'YouTube', '#e23b3b'],
                  ['Qui', 'Facebook', '#3b6fd4'],
                ].map(([day, channel, background]) => (
                  <div
                    key={day}
                    className="rounded-[12px] bg-[#f3f5f3] p-[10px] min-h-[92px]"
                  >
                    <div className="text-[12px] font-[600] text-[#8a978d]">
                      {day}
                    </div>
                    <div
                      className="mt-[10px] rounded-full px-[8px] py-[4px] text-[11px] font-[600] text-white text-center"
                      style={{ background }}
                    >
                      {channel}
                    </div>
                    <div className="mt-[8px] h-[6px] rounded-full bg-[#e3e8e3]" />
                    <div className="mt-[6px] h-[6px] w-2/3 rounded-full bg-[#e3e8e3]" />
                  </div>
                ))}
              </div>
            </div>
            <div
              className={`${funnelBCard} flex items-center gap-[16px] p-[20px]`}
            >
              <span className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-[#e6f3e8]">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M5 12.5l4.5 4.5L19 7.5"
                    stroke="#2e7d40"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div>
                <div className="text-[15px] font-[700] text-[#17201a]">
                  Piloto automático
                </div>
                <div className="text-[13px] text-[#5c6a60]">
                  Executa só dentro dos limites que você autorizou.
                </div>
              </div>
              <span className="ms-auto rounded-full bg-[#3d9a50] px-[12px] py-[6px] text-[12px] font-[600] text-white">
                Ativo
              </span>
            </div>
          </div>
        </section>

        <section id="recursos" className="py-[40px]">
          <h2 className="text-[32px] font-[700] tracking-[-0.3px] text-[#17201a]">
            Uma base para a rotina inteira
          </h2>
          <p className="text-[#5c6a60] mt-[10px] max-w-[720px]">
            Para criadores, negócios locais, lojas, especialistas, afiliados,
            social medias e agências.
          </p>
          <div className="grid grid-cols-3 tablet:grid-cols-2 mobile:grid-cols-1 gap-[16px] mt-[28px]">
            {features.map((feature) => (
              <article key={feature.tag} className={`${funnelBCard} p-[24px]`}>
                <span
                  className="inline-flex rounded-full px-[12px] py-[5px] text-[12px] font-[700] text-white"
                  style={{ background: feature.color }}
                >
                  {feature.tag}
                </span>
                <h3 className="text-[19px] font-[700] text-[#17201a] mt-[16px]">
                  {feature.title}
                </h3>
                <p className="text-[15px] leading-[1.55] text-[#5c6a60] mt-[10px]">
                  {feature.text}
                </p>
              </article>
            ))}
            <article className="rounded-[16px] border border-[#c9d4c9] bg-[#e6f3e8] p-[24px] flex flex-col justify-center">
              <h3 className="text-[19px] font-[700] text-[#17201a]">
                Teste na sua rotina
              </h3>
              <p className="text-[15px] leading-[1.55] text-[#5c6a60] mt-[10px]">
                {TRIAL_DAYS} dias sem cartão para conectar um canal, montar o
                calendário e ver como fica.
              </p>
              <Link
                href="/auth"
                className={funnelBPillPrimary + ' mt-[18px] self-start'}
              >
                Começar agora
              </Link>
            </article>
          </div>
        </section>

        <section id="planos" className="py-[48px]">
          <h2 className="text-[32px] font-[700] tracking-[-0.3px] text-[#17201a]">
            Planos em reais
          </h2>
          <p className="text-[#5c6a60] mt-[10px] max-w-[760px]">
            Mensal ou anual — o anual custa 10× o mensal (2 meses grátis).
            Comece com {TRIAL_DAYS} dias sem cartão e escolha o plano ao
            concluir a avaliação. Gastos de IA são pagos ao provedor escolhido,
            fora da mensalidade.
          </p>
          <div className="grid grid-cols-4 tablet:grid-cols-2 mobile:grid-cols-1 gap-[16px] mt-[28px] items-stretch">
            {Object.values(pricing).map((plan) => {
              const highlighted = plan.current === 'PRO';
              return (
                <article
                  key={plan.current}
                  className={`${funnelBCard} p-[24px] flex flex-col gap-[16px] ${
                    highlighted
                      ? 'border-[#3d9a50]! ring-1 ring-[#3d9a50]/40'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-[8px]">
                    <h3 className="text-[20px] font-[700] text-[#17201a]">
                      {PLAN_DISPLAY_NAMES[plan.current]}
                    </h3>
                    {highlighted && (
                      <span className="rounded-full bg-[#e6f3e8] px-[10px] py-[4px] text-[11px] font-[700] text-[#2e7d40]">
                        Piloto + inteligência
                      </span>
                    )}
                  </div>
                  <p className="text-[#5c6a60]">
                    <strong className="text-[34px] font-[700] tracking-[-0.5px] text-[#17201a]">
                      {money(plan.month_price)}
                    </strong>{' '}
                    /mês
                    <span className="block text-[13px] mt-[2px]">
                      ou {money(plan.year_price)}/ano (2 meses grátis)
                    </span>
                  </p>
                  <ul className="grid gap-[10px] text-[14px] text-[#5c6a60]">
                    <li className="flex gap-[8px]">
                      <Check />
                      {plan.channel} canais
                    </li>
                    <li className="flex gap-[8px]">
                      <Check />
                      {plan.team_members}{' '}
                      {plan.team_members === 1 ? 'usuário' : 'usuários'}
                    </li>
                    <li className="flex gap-[8px]">
                      <Check />
                      {new Intl.NumberFormat('pt-BR').format(
                        plan.posts_per_month,
                      )}{' '}
                      posts/mês
                    </li>
                    <li className="flex gap-[8px]">
                      <Check />
                      {plan.storage_gb} GB de armazenamento
                    </li>
                    {plan.campaigns && (
                      <li className="flex gap-[8px]">
                        <Check />
                        Campanhas e aprovação
                      </li>
                    )}
                    {plan.intelligence && (
                      <li className="flex gap-[8px]">
                        <Check />
                        Inteligência e estratégia
                      </li>
                    )}
                    {plan.pilot && (
                      <li className="flex gap-[8px]">
                        <Check />
                        Piloto automático
                      </li>
                    )}
                    {plan.studio && (
                      <li className="flex gap-[8px]">
                        <Check />
                        Estúdio de produção
                      </li>
                    )}
                    {plan.agency && (
                      <li className="flex gap-[8px]">
                        <Check />
                        Agência / multicliente
                      </li>
                    )}
                    {plan.api && (
                      <li className="flex gap-[8px]">
                        <Check />
                        API e MCP
                      </li>
                    )}
                    {plan.external_link && (
                      <li className="flex gap-[8px]">
                        <Check />
                        Aprovação por link externo
                      </li>
                    )}
                    {plan.pdf_reports && (
                      <li className="flex gap-[8px]">
                        <Check />
                        Relatórios em PDF
                      </li>
                    )}
                  </ul>
                  <Link
                    href={`/auth?plan=${plan.current}&period=MONTHLY`}
                    className={
                      (highlighted
                        ? funnelBPillPrimary
                        : funnelBPillSecondary) + ' mt-auto w-full'
                    }
                  >
                    Começar avaliação
                  </Link>
                </article>
              );
            })}
          </div>
        </section>

        <section id="duvidas" className="py-[40px] max-w-[900px]">
          <h2 className="text-[32px] font-[700] tracking-[-0.3px] text-[#17201a]">
            Dúvidas frequentes
          </h2>
          <div className="mt-[24px] grid gap-[12px]">
            {faq.map(([question, answer]) => (
              <details key={question} className={`${funnelBCard} p-[20px]`}>
                <summary className="font-[600] text-[#17201a] cursor-pointer">
                  {question}
                </summary>
                <p className="text-[#5c6a60] leading-[1.55] mt-[12px]">
                  {answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="rounded-[16px] bg-[#17201a] px-[32px] py-[40px] mobile:px-[24px] my-[24px] flex flex-wrap items-center gap-[24px] justify-between">
          <div>
            <h2 className="text-[26px] font-[700] text-white">
              Comece hoje, sem cartão.
            </h2>
            <p className="text-[#b9c6bc] mt-[8px]">
              {TRIAL_DAYS} dias para conectar seus canais e montar a rotina.
            </p>
          </div>
          <Link href="/auth" className={funnelBPillPrimary}>
            Criar conta grátis
          </Link>
        </section>

        <footer className="border-t border-[#e3e8e3] mt-[24px] py-[24px] flex flex-wrap gap-[20px] text-[14px] text-[#5c6a60]">
          <Link href="/termos" className="hover:text-[#17201a]">
            Termos
          </Link>
          <Link href="/privacidade" className="hover:text-[#17201a]">
            Privacidade
          </Link>
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#17201a]"
          >
            Código-fonte
          </a>
          <span>
            Organicat utiliza Postmill. Licença e atribuições preservadas no
            código-fonte.
          </span>
        </footer>
      </div>
    </main>
  );
}
