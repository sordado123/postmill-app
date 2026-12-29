# Fase 0 · diário de evidências

> **Diário histórico.** Estado vigente em [projectstate](../projectstate.md) e nos registros `FASE-*-KIRI.md`; preços, prazos e listas de pendências citados aqui valem para a data de cada seção e não devem ser usados para "corrigir" o código atual (auditoria de docs D-16, 28/12/2026).

26/12/2026 · revisão `00652c2b38404d7bbf201c2ac85c2fb65245335f` · [estado](../projectstate.md) · [inventário](INVENTARIO.md)

- GitHub confirmou o parent postmill-ai/postmill-app. Remotos origin no fork sordado123/postmill-app e upstream no original. Sem push.
- Contexto exclusivo kiri 0.3.0, API 1.47. Rede organicat-f0. Código via git archive HEAD, sem arquivos pessoais. Node 24.24.0, pnpm 10.34.4 e instalação congelada no contêiner org-f0-app. PostgreSQL 17 e Redis 7 sem portas públicas. Banco exclusivo, volume organicat-f0-pg.
- Topologia equivalente aos serviços de desenvolvimento, com nomes isolados e portas de loopback. Inicialização manual para evitar db push destrutivo. Migrações via prisma-migrate-deploy-safe --no-baseline, 146 finalizadas. Redis PONG. HTTP 200 no host para 4200/auth/login, 3000/auth/can-register e 8288/dev. Handler e Inngest dev reportaram 77 funções.
- Cadastro LOCAL, idioma pt, pela API /auth/register para admin, loja, editor e leitor em domínio sintético organicat.example. Quatro respostas 200 e quatro contas ativadas no banco sem serviço de email configurado. Nomes de contas não implicam papéis. Sem chaves externas.
- Desvios de ensaio: NOT_SECURED apenas em desenvolvimento e API_LIMIT elevado para a varredura. Este ambiente não prova TLS, throttling padrão nem entrega de email.

## Resultado para decisão

O fork mantém valor como base do produto completo. Reaproveitar cadastro, papéis, editor, biblioteca, gestão de campanhas, revisão pública, registro de funções e adaptadores. A API gravou um rascunho pelo compositor manual em português (201 e registro DRAFT confirmado). O produto brasileiro precisa de mudanças antes de aceitar assinantes.

| Prioridade | Achado reproduzido | Entrega responsável |
|---|---|---|
| Alta | Setup novo exige IA. Primeira chave salva desativada fica ativa | F2, onboarding e governança |
| Alta | Preços e armazenamento diferem, graça de sete dias e política de retorno a STARTER | F1, catálogo, Asaas e somente leitura |
| Alta | Aprovação pública persiste, mas o post permanece DRAFT | F4, transição de agenda e deduplicação |
| Alta | PDF responde 500 no trabalhador local. Modal da extensão em /modal/dark/x recebe 400 ao buscar horário em organização sem horários e cai com Invalid time value | F8/F9, trabalhador de PDF. F4, tratamento de horário ausente |
| Média | Portal externo e login em inglês, branding original e mistura de idioma no painel. Avisos de hidratação em callbacks e autorização com parâmetros ausentes | F3/F4, localização e estados condicionais |

**Cobertura.** 129 rotas visitadas em desktop e celular. 119 inspeções de navegação marcadas, dez abertas para conversa de agente, ativação/recuperação por e-mail, OAuth, aplicativo nativo ou extensão. O navegador exercitou 13 áreas adicionais por perfil com editor, membro e leitor. A auditoria não homologa cada ação interna, painel administrativo externo, provedores pagos, e-mails entregues, Pix ou publicação real. Os testes de simulação e o catálogo dos jobs constam no diário. A interface de superadmin separada é mencionada no guia de assinaturas. O fork inclui endpoints administrativos. Homologação do portal de operação continua aberta.

**Esforço.** Manter as faixas por fase em projectstate.md. F1 (18–30 dias úteis) inclui Asaas e ciclo completo. F2 (12–20) inclui corrigir o requisito de LLM e a primeira ativação. F4 (18–32) inclui aprovação para fila, retorno incerto e revisões externas, cuja espera fica fora da estimativa. F6 (28–48) e F7 (24–42) seguem dependentes de validação da qualidade e custo por receita. Produto completo mantido no planejamento.

## F0-01 · Reinício e sessão

Após reiniciar org-f0-app, as quatro contas persistiram. DEV_SEED_DEMO habilitado em uma inicialização para o proprietário sintético. A amostra oficial acrescentou editor, membro e leitor. Resultado no banco: 4 organizações, 7 vínculos, 367 posts. HTTP autenticado retornou 2 marcas, 2 campanhas e 12 integrações da organização de demonstração. Esses canais são fictícios.

Login reproduzido em Chromium 145 com pt-BR. NOT_SECURED=true entre localhost:4200 e localhost:3000 resultou em POST 200 sem cookies e retorno ao login. As configurações de credenciais em apps/backend/src/main.ts e libraries/helpers/src/utils/custom.fetch.func.ts dependem dessa chave. Com NOT_SECURED=false, login pela interface retornou ao dashboard com sessão. Manter padrão seguro em localhost. API e Redis responderam novamente e o handler manteve 77 funções. O limite de requisições segue elevado apenas na auditoria.

## F0-02 · Mapa de reaproveitamento

Varredura de arquivos versionados e leitura dirigida dos fluxos. A busca textual não equivale à leitura linha a linha nem a homologação. README, documentação de desenvolvimento e operação, Compose, .env.example, apps, bibliotecas e registros foram cruzados com a instância.

| Área | Evidência | Decisão |
|---|---|---|
| Cadastro | Organização loja, sem chave. POST /settings/setup/complete → 400 “An active LLM provider is required before completing setup.” Condição em organization.service.ts, completeSetup e docs/developer-docs/setup-gate.md | Alta, backend e UX. Tornar IA opcional também no servidor. A equipe de demonstração já entra configurada e esconde essa barreira |
| Cobrança | pricing.ts tem 9/29/99/249, 1/5/20/100 GB, API já no PRO, webhook no STARTER. payments.service.ts define GRACE_PERIOD_DAYS = 7 | Alta, pagamentos. Catálogo BRL, 5 dias e bloqueio de gravação após expiração. Não interpretar self-host como plano pago |
| Canais, IA e mídia | Inventário de provedores registra 193 módulos, 165 pacotes, 45 sociais, 31 IA e 37 mídia. Pagamentos apple, google, paypal e stripe. Nenhum adaptador Asaas encontrado em apps ou libraries | Estender contrato existente. Aplicativos OAuth, escopos, custos e credenciais externos sem homologação |
| Jobs | index.ts importa 28 dos 29 arquivos. track-run.ts é auxiliar. Inngest /dev e handler concordam em 77 funções. 43 filas post-publish e 34 demais. post-publish.ts agrupa identificadores pelo prefixo antes de hífen | Preservar controle de envio incerto. A suíte focada de 25 arquivos passou 189 testes. Registro e teste unitário não comprovam efeitos reais de cada job |
| Interface | Dicionários en e pt com 9.188 e 9.196 chaves superiores. Nenhuma inglesa ausente em pt, 705 valores idênticos que incluem termos legítimos. Dashboard com “Comment backlog”, “Open inbox” e login com “Sign in” | Revisar textos dinâmicos, modais e emails além do dicionário. Preservar licença e atribuições |
| Dados | AIOrgProviderConfig por organização, campos de governança e rotinas de criptografia no código | Verificar persistência, respostas, exportações, logs e revogação com chave canário antes de afirmar sigilo integral |

Quatro papéis acessaram usuário, permissões, marcas, canais e relatórios JSON das duas campanhas. Consulta /billing/is-trial-finished retornou 200 para proprietário e leitor e 403 para editor e membro. A matriz de rbac-seeder.ts concede leitura geral ao viewer. Validar com produto se convém expor cobrança ao leitor. Arte 1080 × 1080 criada com 201. PUT de compartilhamento de design e calendário retornaram 200, com prazo de duas horas e sem envio externo.

### BYOK · achado impeditivo para autonomia

Em organização de teste sem provedor, PUT /settings/ai/config/anthropic com chave sintética e enabled=false retornou 200. AIOrgProviderConfig continha credencial com prefixo v2 e sem o marcador literal. Marcador ausente em GET /settings/ai/config e no log local da API examinado. Apesar da escolha, isActive e enabled ficaram true. O autoacionamento em org-ai-settings.service.ts chama setActive no primeiro cadastro e org-ai-settings.repository.ts grava os dois flags como true. DELETE retornou 200 e a contagem voltou a zero. Não houve solicitação de geração. Inspeção limitada a esse provedor e a essas superfícies. F2, backend: respeitar a desativação explícita, testar primeira gravação, rotação e ausência de geração sem consentimento.

### Aprovações e portal

No Chromium sem sessão, os links locais de campanha, calendário e design carregaram. O portal de design exibiu “Feedback and approval”. Um comentário público ficou persistido. Duas solicitações de aprovação da mesma arte retornaram 201. Não foi verificada duplicação de efeito. Calendário público retornou 162 posts da amostra no período selecionado. Dos 6 rascunhos, 2 podiam ser revisados. Após aprovação, o item passou a approved e ficou DRAFT, com uma nova tentativa recusada (404). calendar-share.repository.ts, transitionReview, altera a aprovação sem promover o estado. F4, alta: validar a versão, a agenda e a entrada única na fila. Não houve envio social.

Campanha temporária via API: criação 201, edição 200, nome confirmado em releitura, relatórios JSON e CSV 200. PDF 500 na primeira tentativa, Chrome ausente na imagem Node de desenvolvimento. Remoção 200 e ausência confirmada na lista. O Dockerfile de produção aponta PUPPETEER_EXECUTABLE_PATH para o Chromium da distribuição.

## F0-04 · Linha de base em 26/12/2026

**31.847 testes aprovados somando os pacotes e reexecuções sem duplicar casos.** Dez testes externos opcionais sem execução (Matrix 3 e GoToSocial 7). Não equivale a uma passagem única de CI verde. Não inclui os ensaios de navegador, lint, cobertura ou build de produção.

| Execução | Passaram |
|---|---:|
| Helpers, provedores, bibliotecas NestJS | 486 + 5.456 + 13.605 |
| Backend, frontend, commands, SDK e extensão | 2.698 + 9.214 + 51 + 28 + 14 |
| Integração PostgreSQL e Qdrant | 279 + 2 |
| Redis dedicado e vídeo real com Chromium/FFmpeg | 2 + 12 |

- pnpm run test parou em snapshot-catalog-refresh. Continuação por pnpm exec vitest run --root CAMINHO, inclusive apps/sdk separado. Frontend interrompido por pressão de memória e repetido integralmente com --maxWorkers=5 (937 arquivos). O conjunto de 189 casos de jobs já integra o total de backend.
- Replicate, collect-i18n-keys e i18n-guard deram SyntaxError antes dos testes. Dois .mjs de tools/codegen com CRLF no git archive do Windows. Reextração apenas no contêiner via git -c core.autocrlf=false archive na mesma revisão, sem mudar o projeto. Repetição isolada passou 9 + 21 casos. Reproduzir com LF no Linux.
- pnpm run test:int passou 279. Complementos com QDRANT_TEST_URL local (Qdrant 1.15.5), REDIS_URL de teste e RUN_RENDER_INTEGRATION=1 com CI=true, FFmpeg 5.1.9 e Chrome 152. As provas de vídeo usam materiais sintéticos.
- PDF: Chrome instalado não resolveu o HTTP 500. Puppeteer recusou execução como root. Em prova independente com usuário node o Chrome informou falta de sandbox utilizável. Manter servidor protegido e homologar trabalhador compatível. O sucesso no ensaio de vídeo não valida a exportação PDF.
- O cache do Turbopack gerou SIGABRT após reinício, com referência ausente. Cache preservado fora da pasta .next e nova inicialização com cache limpo. A primeira passagem em modo dev teve picos de cerca de 12 GB no processo Next. Não extrapolar para produção.
O inventário registra as duas larguras por entrada, no formato HTTP/caracteres de texto visível. 119 marcações UI representam inspeção de navegação em desktop e celular. As dez restantes dependem de contexto adicional ou apresentaram defeito. Os checkboxes não atestam todos os botões ou integrações. A auditoria adicional percorreu 13 áreas em duas larguras para editor, membro e leitor. Em organização nova o dashboard levou ao setup obrigatório. Modais, callbacks, rotas de uso nativo e links externos têm cobertura distinta da navegação principal.

## Revisão das dez rotas

26/12/2026, mesma revisão no Kiri. As 129 marcações UI indicam inspeção local. Defeitos e dependências de homologação permanecem registrados. Esta rodada substitui o saldo anterior de dez inspeções abertas.

| Rotas | Resultado |
|---|---|
| UI001 | Chat em /agents/new orienta conectar provedor de IA. 27 testes do componente aprovados. Geração real depende de chave BYOK autorizada. |
| UI110, UI112, UI118 | Cadastro sintético dedicado, transporte de e-mail capturado em memória, emissão pelo AuthService original. Links consumidos pela API real. Ativação 200 com estado persistido, redefinição aceita uma vez e repetição recusada, verificação de e-mail confirmada no banco. Suítes dos três componentes aprovadas. Homologação da entrega na caixa postal segue externa. |
| UI116 | Convite já utilizado exibiu aviso em inglês. O link de continuação apontou para /posts, conforme o parâmetro. Quatro testes do fluxo passaram. |
| UI119 | Cancelamento do Instagram retornou aviso de conexão cancelada, parcialmente em inglês. Autorização, renovação e publicação reais exigem conta e aplicativo da rede. |
| UI121 | Cliente temporário local. Consulta 200, recusa 201, aprovação sem PKCE rejeitada. Com S256, aprovação e troca por access token retornaram 201. Clientes de teste removidos. |
| UI123 | /modal/dark/all abriu compositor local. Defeito de /modal/dark/x sem horário configurado continua reproduzido na rodada anterior. |
| UI124, UI125 | Contrato de ponte simulado no Chromium. Formulário Instagram abriu, validação retornou válida e limite de 2.200 caracteres. A tela de adicionar listou canais e explicou a configuração do LINE. Aceite da comunicação no cliente nativo real continua pendente. |

Sete suítes focadas do frontend somaram 60 casos aprovados. Dois casos adicionais do serviço OAuth passaram contra PostgreSQL. São reexecuções da linha de base. Captura de mensagens, simulação de ponte e contas fictícias foram restritas ao Kiri.
