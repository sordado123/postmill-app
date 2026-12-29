# Fase 8 · Comunidade, vendas e agência

> Atualização de 28/12/2026 · [Revisão no PC e no Kiri](evidencias/revisao-muse-kiri.json). Builds e OpenAPI concluídos. [Migrações aplicadas e atualização funcional no Kiri](evidencias/fechamento-funcional-kiri.json). O registro abaixo corresponde à entrega anterior à revisão.

28/12/2026 · Kiri · implementação local a partir do escopo F8-01 a F8-06, após confirmação explícita do João. Sem integração externa real, sem chaves, sem gasto, sem publicação e sem envio de mensagens executados.

## Entrega

A aba **Comunidade, vendas e agência**, dentro de cada marca, concentra painel, caixa unificada, CRM, páginas, testes A/B, vendas, automações, clientes da agência, portal e personalização. Páginas públicas ficam em `/share/p/:id/:slug` e o portal do cliente em `/share/portal/:token`.

- **F8-01:** interações manuais/importadas e unificação dos comentários sociais já sincronizados **das campanhas desta marca** (sem campanha, não importa — segregação entre clientes), com deduplicação por origem+id externo. Classificação de intenção determinística em pt-BR (compra, preço, suporte, reclamação, agendamento, elogio, spam, outro), com reclamação/suporte sempre roteados para humano e spam ignorado. Resposta automática só é marcada como permitida quando o canal permite, há consentimento concedido e a intenção é de baixo risco — nenhum envio é executado nesta fase. Refinamento por IA BYOK é apenas um stub declarado (`aiRefinement: not-configured`); nenhuma chamada paga.
- **F8-02:** CRM por marca com origem, consentimento (desconhecido/concedido/revogado, com data), responsável, etapa com transições validadas (novo → qualificado → proposta → cliente → pós-venda, perdido reabre como novo), tags e deduplicação por e-mail/telefone/@. Revogar consentimento bloqueia contato/resposta automática. Revisões otimistas como no piloto.
- **F8-03:** páginas de venda (rascunho/publicada/arquivada) com catálogo (preço pode ser “sob consulta”), formulário configurável, consentimento de contato e de rastreamento separados — sem consentimento de rastreamento, UTM não é atribuída. Link com UTM e payload de QR (renderização com a biblioteca `qrcode` já presente no frontend). Testes A/B com atribuição determinística por visitante, pesos, resultados com taxa nula sem visitas e vencedor só com amostra mínima (30 visitas/variante), sem alegação causal.
- **F8-04:** fontes de venda apenas por importação manual local CSV/JSON (nenhum conector externo, nenhuma chave), com deduplicação por fonte+pedido, reembolso (`REFUNDED`), pendente fora da receita, vínculo por e-mail quando existe e “sem vínculo” explícito quando não existe. Automações locais por prioridade (menor primeiro, parar ao casar configurável): qualificar, marcar cliente, etiquetar, atribuir responsável e sinalizar humano — nenhuma ação externa (sem envio de mensagem).
- **F8-05:** painel consolidado com funil por etapa, intenções, receita confirmada menos reembolsos, custos confirmados do piloto (Fase 7), resultado, compradores identificados, taxa de recompra e retenção por coorte mensal, visitas/formulários/conversão e experimentos. **Dado ausente é `null` (“sem dados”), nunca zero**, com lista explícita do indisponível.
- **F8-06:** visão de agência com todos os clientes (marcas) da organização em linhas segregadas; portal do cliente por link com token guardado só como hash SHA-256, validade (até 90 dias) e revogação, mostrando só a marca do link (sem contatos/PII de outras marcas), no mesmo espírito dos links externos de aprovação; relatório imprimível em HTML e PDF pela mesma infraestrutura Puppeteer dos relatórios de campanha (PDF gateado pelo plano Agência+, como F1-04); personalização por marca (nome exibido, cores, logo HTTPS, boas-vindas do portal) aplicada à página pública, ao portal e ao relatório.

Backend com escopo por organização/marca, RBAC `brands:read/update`, políticas de plano (`brands`, `external_link`, `pdf_reports`) e o guard global de somente-leitura da Fase 1 nas mutações autenticadas, como no piloto. Superfícies públicas com throttling e apenas páginas publicadas/tokens válidos.

## Migração

`20261228220000_commerce_agency` é aditiva (nove tabelas novas: `CrmContact`, `CrmInteraction`, `SalesPage`, `SalesPageEvent`, `AbExperiment`, `SaleRecord`, `AutomationRule`, `AgencyPortalLink`, `BrandPersonalization`), aprovada no guard de alterações destrutivas (`tools/db/schema-destructive-guard.mjs`: nenhum comando destrutivo) e schema validado com Prisma. **Ainda não foi aplicada** em banco persistente nem descartável nesta entrega — aplicar e conferir faz parte do fechamento, junto com a migração da Fase 7.

## Verificação e estado

Testes unitários focados do núcleo aprovados: **14 testes** (`libraries/helpers/src/organicat/commerce.spec.ts`: intenção/roteamento/consentimento, fluxo de etapas, UTM/QR, atribuição e resultados A/B sem zero forçado, CSV/JSON/deduplicação/reembolso, prioridade de automação, painel com ausência ≠ zero/retenção por coorte, personalização). Como o `node_modules` desta cópia segue vazio e a instalação bloqueada pela política de confiança, rodaram com o Vitest emprestado de `~/workspace/postmill-test` e alias temporário para o `zod` emprestado, apontando para o código desta cópia — mesmo arranjo da Fase 7. Conferência de sintaxe (transpile) dos arquivos novos e `prisma validate` aprovados; isso é apenas indicativo.

Não foram executados: builds de produção, typecheck completo, suítes completas, regeneração do OpenAPI (rotas `/commerce/...` e `/public/commerce/...` ainda não estão em `openapi.yml`), aplicação da migração, jornada no navegador, PDF real com Chromium, nenhuma integração comercial externa, nenhum envio de mensagem. Portanto esta entrega **não declara aceite integrado nem homologação externa**.

Limites conhecidos: conectores comerciais reais (por prioridade, um a um) ficam para homologação com contas/chaves do operador; a caixa unificada importa comentários apenas de campanhas da marca (comentários sem campanha não têm marca confiável); formulário público cria/atualiza contato mesmo se a organização estiver somente-leitura (captura de lead não é gateada por assinatura nesta fatia — decidir no aceite); catálogo da página é editado de forma simples na tela (um produto por criação; edição completa via API); custos do painel são só os gastos confirmados do piloto, não mídia paga externa; retenção exige venda vinculada a contato.

## Dependências

- Aplicar as migrações das Fases 7 e 8 e conferir em banco descartável; builds, OpenAPI e suítes completas no fechamento integrado.
- Aceite F8-01 a F8-06 (duplicar comentário/reclamação, lead por palavra-chave e revogação, página em celular negando rastreamento, venda/repetição/reembolso por conector aceito, métricas contra amostra conhecida, alternar cliente/PDF/link expirado sem cruzar marcas).
- Contas, chaves e contratos de cada conector comercial que o João aprovar, um por vez, com reconciliação — nenhum foi conectado.
- Domínio público e HTTPS para páginas/portal fora do ambiente local.
