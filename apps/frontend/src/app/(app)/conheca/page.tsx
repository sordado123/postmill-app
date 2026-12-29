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
export default function Page() {
  return (
    <main id="conteudo" className="bg-newBgColor text-textColor min-h-screen">
      <PublicPtBrLocale />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:p-[12px]">
        Ir ao conteúdo
      </a>
      <div className="max-w-[1200px] mx-auto p-[32px] mobile:p-[20px]">
        <header className="flex items-center justify-between gap-[16px] flex-wrap py-[12px]">
          <Link href="/conheca" aria-label={PRODUCT_NAME}>
            <Wordmark height={28} />
          </Link>
          <nav aria-label="Navegação pública" className="flex gap-[20px]">
            <a href="#recursos">Recursos</a>
            <a href="#planos">Planos</a>
            <a href="#duvidas">Dúvidas</a>
            <Link href="/auth/login">Entrar</Link>
          </nav>
        </header>
        <section className="py-[80px] mobile:py-[40px] max-w-[850px]">
          <p className="eyebrow-label">Conteúdo com direção e identidade</p>
          <h1 className="text-[56px] mobile:text-[36px] leading-tight font-bold mt-[16px]">
            Sua operação orgânica, do briefing ao calendário.
          </h1>
          <p className="text-[20px] text-newTableText mt-[24px]">
            Reúna marcas, produtos, materiais e canais. Crie com seu time,
            revise e acompanhe a rotina de conteúdo. Use IA com suas próprias
            chaves quando quiser.
          </p>
          <Link
            href="/auth"
            className="inline-flex rounded-[8px] bg-btnPrimary text-white px-[24px] py-[14px] mt-[28px] focus-visible:ring-2 focus-visible:ring-btnPrimary"
          >
            {TRIAL_DAYS} dias sem cartão
          </Link>
        </section>
        <section id="recursos" className="py-[32px]">
          <h2 className="text-[32px] font-bold">
            Uma base para a rotina inteira
          </h2>
          <div className="grid grid-cols-3 mobile:grid-cols-1 gap-[20px] mt-[24px]">
            {[
              [
                'Memória por marca',
                'Voz, público, restrições, ofertas confirmadas e referências na mesma área.',
              ],
              [
                'Criação editável',
                'Editor visual, biblioteca e modelos brasileiros para começar sem uma chamada de IA.',
              ],
              [
                'Calendário e equipe',
                'Organize publicações e colaboração conforme o plano e as capacidades dos canais conectados.',
              ],
            ].map(([title, text]) => (
              <article
                key={title}
                className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[24px]"
              >
                <h3 className="text-[20px] font-semibold">{title}</h3>
                <p className="text-newTableText mt-[12px]">{text}</p>
              </article>
            ))}
          </div>
          <p className="mt-[24px] text-newTableText">
            Para criadores, negócios locais, lojas, especialistas, afiliados,
            social medias e agências. Sem promessa de viralização ou resultado
            garantido.
          </p>
        </section>
        <section id="planos" className="py-[48px]">
          <h2 className="text-[32px] font-bold">Planos em reais</h2>
          <p className="text-newTableText mt-[12px]">
            IA cobrada pelo provedor. Mensal ou anual (10× o mensal: 2
            meses grátis). Escolha o plano ao concluir a avaliação.
          </p>
          <div className="grid grid-cols-4 tablet:grid-cols-2 mobile:grid-cols-1 gap-[20px] mt-[24px]">
            {Object.values(pricing).map((plan) => (
              <article
                key={plan.current}
                className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[24px] flex flex-col gap-[16px]"
              >
                <h3 className="text-[24px]">
                  {PLAN_DISPLAY_NAMES[plan.current]}
                </h3>
                <p>
                  <strong className="text-[32px]">
                    {money(plan.month_price)}
                  </strong>{' '}
                  /mês
                </p>
                <ul className="grid gap-[10px] text-newTableText">
                  <li>{plan.channel} canais</li>
                  <li>{plan.team_members} usuários</li>
                  <li>{plan.storage_gb} GB de armazenamento</li>
                  <li>
                    {new Intl.NumberFormat('pt-BR').format(
                      plan.posts_per_month,
                    )}{' '}
                    posts/mês
                  </li>
                  <li>
                    ou {money(plan.year_price)}/ano (2 meses grátis)
                  </li>
                  {plan.campaigns && <li>Campanhas e aprovação</li>}
                  {plan.intelligence && <li>Inteligência e estratégia</li>}
                  {plan.pilot && <li>Piloto automático</li>}
                  {plan.studio && <li>Estúdio de produção</li>}
                  {plan.agency && <li>Agência / multicliente</li>}
                  {plan.api && <li>API e MCP</li>}
                  {plan.external_link && <li>Aprovação por link externo</li>}
                  {plan.pdf_reports && <li>Relatórios em PDF</li>}
                </ul>
                <Link
                  href="/auth"
                  className="mt-auto rounded-[8px] border border-newTableBorder p-[12px] text-center hover:bg-boxHover"
                >
                  Começar avaliação
                </Link>
              </article>
            ))}
          </div>
        </section>
        <section id="duvidas" className="py-[32px] max-w-[900px]">
          <h2 className="text-[32px] font-bold">Dúvidas frequentes</h2>
          <div className="mt-[24px] grid gap-[12px]">
            {faq.map(([question, answer]) => (
              <details
                key={question}
                className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[20px]"
              >
                <summary className="font-semibold cursor-pointer">
                  {question}
                </summary>
                <p className="text-newTableText mt-[12px]">{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <footer className="border-t border-newTableBorder mt-[48px] py-[24px] flex flex-wrap gap-[20px] text-[14px] text-newTableText">
          <Link href="/termos">Termos</Link>
          <Link href="/privacidade">Privacidade</Link>
          <a href={SOURCE_URL} target="_blank" rel="noreferrer">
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
