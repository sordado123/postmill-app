# Organicat · Estado do projeto

**29/12/2026 · Validação das fases 0–9 no Kiri.** [Fork](https://github.com/sordado123/postmill-app) em `f3bb4bdcf` com ajustes locais. [Banco persistente atualizado para 179 migrações](organicat/evidencias/migracao-regressao-kiri.json). A aplicação de teste usa uma instância separada. [Bloqueios](organicat/REGISTROS.md) · [Lançamento](organicat/LANCAMENTO.md).

### [Evidência dos testes no Kiri](organicat/evidencias/validacao-pull-kiri.json)

- [x] Antes do pull, 32.176 testes aprovados nos oito pacotes após repetições e 286 de integração aprovados. Dez testes com serviços externos ignorados.
- [x] Após o pull, 429 testes focados aprovados, tipos de backend, frontend e provedores verificados, ambos os builds aprovados, lint dos cinco arquivos corrigidos e OpenAPI regenerado sem divergência.
- [x] Validar 179 migrações em base descartável e comparar o histórico persistente em leitura.
- [x] Recuperar os três SQL originais, remover a promoção automática e ensaiar a atualização sobre backup restaurado e banco vazio. [Evidência](organicat/evidencias/migracao-regressao-kiri.json)
- [x] Aplicar as duas migrações no banco persistente pelo Prisma. Histórico 179/179 sem divergências, zero superadmins, 9 usuários, 6 organizações, 368 posts e 12 integrações preservados.
- [x] Corrigir a prioridade OAuth e verificar a versão da organização, a renovação e os acessos de leitura e gravação do painel com perfis sintéticos. [Evidência](organicat/evidencias/migracao-regressao-kiri.json)
- [~] Repetir a suíte completa na revisão corrigida. Referência anterior ao pull no Chromium com 127 aprovações, 87 falhas e 18 ignorados.
- [ ] Homologar Asaas, OAuth, publicação, provedores de IA, fontes, e-mail e conectores comerciais. Validar infraestrutura externa e restauração.

## Como manter

- Este arquivo controla entregas. A [matriz de aceite](organicat/ACEITE.md) controla resultados de teste e o [inventário](organicat/INVENTARIO.md) controla a cobertura da auditoria.
- Marcar uma entrega com `[x]` apenas depois de executar o aceite de mesmo ID e anexar referência de evidência sanitizada, data, ambiente e revisão. Código encontrado ou simulação isolada não comprovam integração externa.
- Registrar bloqueio, responsável e próximo passo em [registros](organicat/REGISTROS.md). Reabrir item e teste se houver regressão. Para trabalho novo, adicionar ID estável nas duas listas, sem renumerar antigos.
- No fim de cada sessão atualizar fase, próximos passos, decisões, evidências e pendências. Fechar a fase só com critérios atendidos, relatório entregue e sem falha impeditiva. Preservar histórico. Não começar código de produto antes do relatório da Fase 0.

## Preparação comprovada

- [x] Fork criado no GitHub e repositório original clonado com histórico. Evidência histórica: consulta do parent retornou postmill-ai/postmill-app.
- [x] Inspeção estática inicial de estrutura, preços, cobrança e publicação. [Achados e limitações](organicat/AUDITORIA.md).
- [x] [Playbook do produto](PLAYBOOK.md) criado como documento de trabalho.
- [x] [Piloto automático e estúdio](organicat/PILOTO.md) criado como documento de trabalho.
- [x] [Arquitetura e desenvolvimento](organicat/ENGENHARIA.md) criado como documento de trabalho.
- [x] [Integrações e homologação](organicat/INTEGRACOES.md) criado como documento de trabalho.
- [x] [Fase 0 e ambiente Kiri](organicat/AUDITORIA.md) criado como documento de trabalho.
- [x] [Inventário de páginas e tarefas](organicat/INVENTARIO.md) criado como documento de trabalho.
- [x] [Plano de testes](organicat/TESTES.md) criado como documento de trabalho.
- [x] [Cenários por entrega](organicat/ACEITE.md) criado como documento de trabalho.
- [x] [Operação, lançamento e recuperação](organicat/OPERACAO.md) criado como documento de trabalho.
- [x] [Decisões, riscos e modelos de evidência](organicat/REGISTROS.md) criado como documento de trabalho.
- [x] Configurar origin do fork após conferir destino e manter upstream original. Não enviar alterações automaticamente.

## Fases e esforço inicial

Dias úteis de uma pessoa em dedicação integral, incluindo desenvolvimento, testes e documentação. Hipóteses de planejamento sujeitas à auditoria, sem espera de revisões externas. Fases 5–8 variam com as fontes e conectores aprovados. A estimativa cobre uma primeira seleção de integrações comerciais. Reestimar cada conector adicional.

| Fase | Dias | Critério de saída |
|---|---:|---|
| 0 · Auditoria do fork no Kiri | 3–6 | Relatório entregue antes de alterar a aplicação |
| 1 · Assinaturas e permissões comerciais | 18–30 | Ciclo financeiro completo no sandbox e bloqueio no servidor |
| 2 · Identidade, acesso e BYOK | 12–20 | Operação manual completa e chaves protegidas |
| 3 · Experiência brasileira e marcas | 15–26 | Jornada em português e materiais de marca reutilizáveis |
| 4 · Canais, calendário e aprovações | 18–32 | Publicação rastreável e sem reenvio cego |
| 5 · Inteligência e estratégia | 14–25 | Toda pauta tem origem, hipótese e custo |
| 6 · Estúdio e produção em lote | 28–48 | Projeto editável gera um Reel completo e peças derivadas |
| 7 · Piloto automático e agente | 24–42 | Ensaio completo com falhas e controle humano |
| 8 · Comunidade, vendas e agência | 25–45 | Origem do contato até o resultado comercial |
| 9 · Operação e lançamento | 15–28 | Instalação limpa, restauração e aceite final |

## Fase 0 · Auditoria do fork no Kiri

Progresso parcial em 26/12/2026. Detalhes e limitações no [diário](organicat/FASE-0.md).

- [x] Validar cadastro local, persistência e papéis da equipe sintética.
- [x] Conferir 77 funções no Inngest e executar as 25 suítes específicas disponíveis.
- [x] Testar o bloqueio de onboarding sem chave e cadastrar/remover uma chave fictícia.
- [x] Validar o comentário público de design e a aprovação externa de rascunho no calendário.
- [x] Exercitar criação, alteração, leitura, JSON, CSV e remoção da campanha de teste.
- [x] Revalidar PDF com Chrome 152. Bloqueio de sandbox confirmado no trabalhador local.
- [x] Entregar relatório local com 129 rotas visitadas em duas larguras, 119 inspeções encerradas e dez pendências documentadas. [Relatório](organicat/FASE-0.md)
- [x] Revisar as dez rotas condicionais no Kiri e registrar sucesso, falha ou dependência por rota. [Evidência](organicat/FASE-0.md#revisão-das-dez-rotas)
- [ ] Homologar serviços externos, cliente nativo real e cobertura administrativa integral.

- [x] F0-01 · Iniciar serviços no Kiri com banco descartável. [Prova](organicat/FASE-0.md)
- [x] F0-02 · Revisar README, docs, apps, bibliotecas, Compose, ambiente, provedores e jobs. [Prova](organicat/FASE-0.md)
- [~] F0-03 · Contas e organização sintéticas testadas. Foram visitadas 105 rotas como administrador. Faltam ações por papel e dispositivo. [Evidência](organicat/evidencias/validacao-pull-kiri.json)
- [x] F0-04 · Estabelecer linha de base das suítes originais. [Prova](organicat/FASE-0.md)
- [ ] F0-05 · Revisar achados e estimativas.

## Fase 1 · Assinaturas e permissões comerciais

- [~] F1-01 · Mapear os quatro planos e definir cotas em aberto. Catálogo BRL em `pricing.ts` (49/149/399/799, graça 5 dias, trial 14); anual 10× o mensal desde o lançamento (D15) e posts Agência 3.000 / Agência+ 10.000 (D16) decididos em 28/12/2026 e no catálogo local; exportações/marcas/trial seguem D06 restante. [Evidência](organicat/FASE-1.md)
- [~] F1-02 · Ativar 14 dias e impedir repetição abusiva. Migration TrialClaim aplicada. Cadastro com trial sem cartão, expiração exata e recusa de reutilização por alias de e-mail verificados no Kiri. Cenários adicionais de abuso e convite seguem no aceite. [Evidência](organicat/FASE-1.md)
- [~] F1-03 · Aplicar canais, posts, usuários, GB e exportações. Enforcement auditado e presente; exportações seguem D06. [Evidência](organicat/FASE-1.md)
- [~] F1-04 · Autorizar campanhas, aprovações, analytics, PDF, API e webhooks. Gateados conforme catálogo: campanhas/aprovação/API/MCP no Profissional+, PDF/link externo no Agência+, webhooks desde o Essencial (cotas 1/5/20). Decisão do João em 26/12/2026: manter o código como está e alinhar o playbook (D06a). Gates F5–F8 decididos em 28/12/2026 (D17): Inteligência/Piloto no Profissional+, Estúdio/visão de agência multicliente no Agência+, núcleo comercial de marca única nos planos inferiores. [Evidência](organicat/FASE-1.md)
- [~] F1-05 · Implementar adaptador, checkout e histórico. Adaptador Asaas atrás da interface do kernel com checkout por `invoiceUrl`, webhook por token, histórico e reembolso; CPF/CNPJ coletado via DTO e cliente Asaas criado; UI do checkout coletando nome do pagador + CPF/CNPJ quando o provedor é Asaas (primeira assinatura e tela de planos, com máscara/validação e bloqueio); falta homologar no sandbox. [Evidência](organicat/FASE-1.md)
- [ ] F1-06 · Autenticar, deduplicar e reconciliar.
- [~] F1-07 · Avisar antes e no vencimento, conceder cinco dias. Cron diário: trial 3d, renovação mensal 3d/anual 7d, aviso no vencimento e 1d antes do fim da graça, pt-BR, idempotente via ledger; decisão aberta: e-mails do Asaas vs Organicat (duplicidade). [Evidência](organicat/FASE-1.md)
- [~] F1-08 · Proporcionalidade com prévia e confirmação implementada e testada mockada (2026-12-27, ver organicat/FASE-1.md); flags Asaas desligadas até homologação sandbox (F1-06); política de troca aprovada pelo João em 27/12/2026 (D08).
- [~] F1-09 · Encerrar no fim do período mantendo os dados. Cancelamento mantém acesso até o fim (webhook de delete com preservePaidTime), desfazer recria a assinatura Asaas cobrando no fim do período, dados preservados; falta homologar no sandbox (F1-06). [Evidência](organicat/FASE-1.md)
- [~] F1-10 · Bloquear mutações e publicação por todas as entradas. Org sem assinatura viva é somente-leitura: guard global bloqueia mutações HTTP (402 pt-BR) mantendo leitura/exportação/billing; publicação agendada, API/MCP, aprovação externa, dispatch de webhooks e autopost gateados; falta homologar no sandbox (F1-06). [Evidência](organicat/FASE-1.md)

## Fase 2 · Identidade, acesso e BYOK

- [~] F2-01 · Contexto e troca de organização protegidos; revogação e isolamento conferidos em PostgreSQL. Falta aceite integrado de convites, papéis, mídia e caches.
- [~] F2-02 · IA opcional no servidor e onboarding implementados; componentes e publicação simulada aprovados. Falta jornada completa no navegador.
- [~] F2-03 · Guias, catálogo e erros seguros implementados; 35 casos simulados aprovados. Falta homologação com chaves reais.
- [~] F2-04 · Cifra, máscara, rotação e revogação entre versões implementadas e verificadas localmente. Falta auditoria integrada de todas as superfícies.
- [~] F2-05 · Painel por organização, custo estimado/desconhecido e deduplicação implementados. Falta copy real controlada com chave BYOK.

## Fase 3 · Experiência brasileira e marcas

- [~] F3-01 · Nome e identidade configurável implementados. Logo, cores finais, domínio e remetente aguardam aprovação D09.
- [~] F3-02 · Padrão pt-BR, datas, novos cadastros e marcas, catálogos e e-mails principais implementados. Auditoria completa de rotas, erros e mensagens no fechamento.
- [~] F3-03 · Página pública, catálogo real, FAQ e cadastro implementados. Documentos legais do operador e fonte da revisão publicada pendentes.
- [~] F3-04 · Memória comercial versionada integrada à voz e à marca selecionada. Aceite de atualização, exclusão e troca de marca reservado à rodada final.
- [~] F3-05 · Seis modelos brasileiros com texto e arte editáveis implementados. Exportação e inspeção visual nos seis nichos pendentes para a rodada final.


### Implementação da Fase 3

- [x] Identidade configurável e nome Organicat nas superfícies principais.
- [x] Padrões brasileiros e tradução dos novos fluxos e e-mails de acesso.
- [x] Página pública com preços do servidor e acesso ao cadastro.
- [x] Produtos e briefing por marca com revisão e regras para uso pela IA.
- [x] Modelos editáveis para os seis nichos previstos.
- [x] Builds de produção do backend e frontend.
- [x] Migração aditiva aplicada no banco persistente e OpenAPI regenerado.
- [x] API e página pública em HTTP 200, raiz direcionando para /conheca.
- [ ] Aceite visual, funcional e de exportação integrado.
- [ ] Aprovações e configuração D09 antes do lançamento.

[Detalhes da Fase 3](organicat/FASE-3-KIRI.md).

## Fase 4 · Canais, calendário e aprovações

- [~] F4-01 · Guias de aplicativos, escopos, callbacks e roteiro criados. Autorização, recusa e revisão pública aguardam os aplicativos externos.
- [ ] F4-02 · Homologar Instagram, TikTok, YouTube e LinkedIn com aplicativos OAuth, contas de teste e HTTPS autorizado. Dependência externa.
- [~] F4-03 · Núcleo de calendário/filas preservado; versões editoriais, restauração e conferência de revisão/data no worker implementadas. Aceite completo no fechamento.
- [~] F4-04 · Aprovação vinculada à revisão e conversa completa, com invalidação após edição. Nota de alteração existente preservada. Aceite integrado pendente.
- [~] F4-05 · Destinos repetidos recusados; ledger persistente e recuperação manual implementados. Simulações completas de falha e homologação por rede ficam para o fechamento.
- [~] F4-06 · Painel de conexões, validade, falha recente e recuperação implementado. Expiração e reconexão reais dependem das contas externas.

### Implementação da Fase 4

- [x] Guia por rede e dependências externas documentados.
- [x] Histórico editorial e restauração em rascunho implementados.
- [x] Aprovação vinculada à revisão e invalidação de conversa implementadas.
- [x] Registro persistente de tentativas e recuperação manual implementados.
- [x] Painel de operação, validade e histórico implementado.
- [x] Migração conferida em PostgreSQL descartável, sem chamadas externas.
- [x] Builds de produção do backend e frontend e OpenAPI regenerado.
- [x] Duas migrações aplicadas no banco persistente.
- [x] Aplicação reiniciada; painel e APIs de operação em HTTP 200.
- [ ] Aceite integrado e publicação real autorizada por rede.

[Entregas e pendências](organicat/FASE-4-KIRI.md).

## Fase 5 · Inteligência e estratégia

- [~] F5-01 · Cadastro de fontes, autorização, validade e custo declarado implementado. Cobertura, licenças e preços reais dependem das fontes/contratos externos.
- [x] F5-02 · Comparação por perfil, formato e janela com resultado de 6× e sinalização de histórico insuficiente. Fontes reais em F5-01. [Evidência](organicat/evidencias/validacao-pull-kiri.json)
- [~] F5-03 · Banco de ideias, revisão textual local e análise opcional BYOK implementados. Revisão visual, IA real e aceite integrado pendentes.
- [~] F5-04 · Planejamento semanal por marca, campanha, fuso, sazonalidade e custo implementado, com preservação manual. Aceite integrado no fechamento.

### Implementação da Fase 5

- [x] Fontes manuais, RSS autorizado e acervo próprio implementados.
- [x] Registro de permissão, validade e custo desconhecido/declarado.
- [x] Radar e comparação de métricas por janela e formato.
- [x] Banco de ideias com revisão local e IA opcional.
- [x] Planejamento semanal integrado às marcas, campanhas e calendário.
- [x] Builds de produção e conferência mínima em PostgreSQL descartável.
- [x] Migração persistente aplicada e OpenAPI regenerado.
- [x] Aplicação reiniciada; tela, workspace e integração com o calendário em HTTP 200.
- [ ] Homologação de fontes externas, análise BYOK real e testes completos.

[Entregas, limites e dependências](organicat/FASE-5-KIRI.md).

## Fase 6 · Estúdio e produção em lote

- [~] F6-01 · Receitas de série faceless/produto e cópias independentes por peça implementadas. Aceite integrado pendente.
- [~] F6-02 · Briefing, pautas da Fase 5, fontes, ganchos e storyboard guiado/editável implementados. Aceite editorial completo pendente.
- [~] F6-03 · Acervo próprio/licenciado, validade, revogação e revalidação de fontes/arquivos implementados. Direitos reais dependem do operador.
- [~] F6-04 · Voz BYOK explícita por cena, cortes, volume, duração e revisão humana da sincronização implementados. Áudio real e homologação dependem de chave, voz e custo autorizado.
- [~] F6-05 · Designer, prévia, capa, TXT, exportação e rascunho único na agenda integrados. Aceite multimídia e publicação real pendentes.
- [~] F6-06 · Arte, carrossel, Story, Reel, texto, capa, cortes e horizontal implementados no contrato nativo. Limite atual de 180 segundos; vídeos acima disso continuam pendentes de ampliação.
- [~] F6-07 · Lote de 30, repetição concorrente, pausa, retomada e aprovação parcial de textos conferidos. Falta validar custos de geração com provedor real. [Evidência](organicat/evidencias/validacao-pull-kiri.json)

### Implementação da Fase 6

- [x] Receitas, peças, materiais, saídas e operações persistentes, com escopo por organização/marca e revisões otimistas.
- [x] Preparação local de documentos nativos e versões independentes; contrato estrito conferido para sete formatos visuais.
- [x] Cadastro de licenças e revalidação de arquivos, máscaras/originais, contexto da marca e fontes vinculadas.
- [x] Narração opcional com provedor explícito, consentimento de custo e reaproveitamento por conteúdo; nenhuma chamada paga executada.
- [x] Aprovação pela revisão/documento/contexto/licenças e chave durável para inserir o rascunho da agenda uma única vez.
- [x] Migração aditiva aplicada no banco persistente e conferida em banco descartável; nenhum objeto Mastra removido.
- [x] Builds de produção, OpenAPI regenerado e aplicação reiniciada com os artefatos finais; workspace, tela e saúde em HTTP 200. Fluxo mínimo de texto até a agenda sem duplicação conferido.
- [ ] Aceite integrado F6-01 a F6-07 e testes completos, mantidos para o fechamento por orientação do usuário.
- [ ] Homologação com provedores reais, materiais licenciados e publicação nas redes.

[Entrega e limites](organicat/FASE-6-KIRI.md). O escopo atual sincroniza áudio/texto por cena com revisão humana; não declara alinhamento automático por palavra nem renderização acima de 180 segundos.

## Fase 7 · Piloto automático e agente

- [~] F7-01 · Políticas manual/copiloto/automático por organização, marca, campanha e destino implementadas (prevalece a mais restritiva; pausa em qualquer escopo; simulação sem gasto antes de ativar). Aceite integrado pendente.
- [~] F7-02 · Reserva atômica por chamada paga (roteiro e revisão), tetos diário/mensal UTC por escopo, conciliação com comprovante, liberação só com ausência de cobrança confirmada e pausa da organização em estouro implementados. Nenhuma chamada paga executada; homologação com provedor pendente.
- [~] F7-03 · Revisões técnica, visual, editorial e comercial implementadas; bloqueio crítico não é liberado por média nem pela IA, dúvida vai para revisão humana vinculada à versão. Aceite com mídia real pendente.
- [~] F7-04 · Rotina diária, lote e regra visual com peças, receita ou pauta aprovada. Executor registrado e primeiro uso Profissional conferido sem Estúdio. Faltam aceite de vários dias e reinício durante execução.
- [~] F7-05 · Histórico de decisões por operação, pausa de operação/execução e retomada seletiva implementados na aba Piloto automático da marca. Aceite integrado pendente.
- [~] F7-06 · Medição em 48h/7d contra mediana comparável (ausência de dado nunca vira zero), hipótese de uma variável com aplicar/reverter e reativação exigida implementados. Aceite com métricas reais pendente.

### Implementação da Fase 7

- [x] Backend do piloto (políticas, operações, execuções, eventos de auditoria, reservas de gasto) com escopo por organização/marca e revisões otimistas, iniciado no PC e completado no Kiri.
- [x] Migração aditiva `20261228210000_pilot_autopilot` gerada por diff do schema e aprovada no guard destrutivo; aplicada no banco persistente do Kiri.
- [x] Aba **Piloto automático** em cada marca: políticas, operações, simulação/ativação, execuções, quatro controles, verba/conciliação, aprendizado e histórico.
- [x] Núcleo do piloto conferido no Kiri, incluindo a fila por receita, reservas concorrentes e pausa por estouro. [Evidência](organicat/evidencias/revisao-muse-kiri.json).
- [ ] Aceite integrado F7-01 a F7-06 e homologação com provedores/redes reais.

[Entrega e limites](organicat/FASE-7-KIRI.md). IA é opcional e BYOK; nenhuma chamada paga, publicação ou gasto foi executado nesta fase.

## Fase 8 · Comunidade, vendas e agência

- [~] F8-01 · Caixa unificada, classificação local, refinamento BYOK opcional e resposta pública por regra com perfil vinculado e duplo consentimento. Aceite real com rede e IA pendente.
- [~] F8-02 · CRM com origem, consentimento revogável, responsável e etapa com transições validadas implementado, segregado por marca. Aceite integrado pendente.
- [~] F8-03 · Páginas com catálogo, formulário, QR, UTM (sem atribuição sem consentimento de rastreamento) e testes A/B determinísticos com amostra mínima implementados. Domínio/HTTPS e aceite em celular pendentes.
- [~] F8-04 · Vendas apenas por importação manual CSV/JSON com deduplicação, reembolso e sem-vínculo explícito; automações locais por prioridade implementadas. Nenhum conector externo conectado — homologação por conector pendente.
- [~] F8-05 · Painel consolidado (funil, receita, reembolsos, custos confirmados do piloto, recompra/retenção por coorte, experimentos) com ausência de dado como “sem dados”, nunca zero. Conferência contra amostra conhecida pendente.
- [~] F8-06 · Visão de agência por cliente, portal com link expirável/revogável (token só como hash), relatório HTML imprimível e PDF pela infra de campanhas (gate Agência+) e personalização por marca implementados. Aceite integrado pendente.

### Implementação da Fase 8

- [x] Backend de comunidade/vendas/agência com escopo por organização/marca, RBAC, políticas de plano e guard de somente-leitura, mais superfícies públicas com throttling (página publicada e portal).
- [x] Migração aditiva `20261228220000_commerce_agency` aprovada no guard destrutivo e schema validado; aplicada no banco persistente do Kiri.
- [x] Aba **Comunidade, vendas e agência** em cada marca, página pública e portal do cliente em pt-BR.
- [x] Testes focados de comércio e compilação conferidos no Kiri. [Evidência](organicat/evidencias/revisao-muse-kiri.json).
- [ ] Aceite integrado F8-01 a F8-06 e homologação de conectores comerciais reais.

[Entrega e limites](organicat/FASE-8-KIRI.md). Nenhuma integração externa, chave, gasto ou envio foi executado nesta fase.

## Fase 9 · Operação e lançamento

- [~] F9-01 · Operar organizações, receita, assinaturas, inadimplência, jobs, concessões e cupons.
- [~] F9-02 · Verificar e-mail, limitar trial e detectar publicação em massa.
- [~] F9-03 · Versionar consentimentos, exportar e excluir dados.
- [~] F9-04 · Documentar e validar Compose, HTTPS e persistência.
- [~] F9-05 · Automatizar backup diário externo e testar restauração.
- [~] F9-06 · Implantar verificações, logs estruturados e alertas.
- [~] F9-07 · Atualizar README, fonte correspondente, avisos e aceite de ponta a ponta.

### Conferência das Fases 7–9 no Kiri · 28/12/2026

- [x] Builds de produção, OpenAPI regenerado e política do lockfile conferidos.
- [x] Ensaio sem dados reais da atualização de 152 para 176 migrações. Prisma sem diferenças e 59 restrições validadas.
- [x] 285 testes focados e conferência HTTP de rotas públicas e acesso anônimo.
- [x] Compose e scripts de implantação conferidos com configuração fictícia.
- [x] Backup, ensaio de restauração, 25 migrações persistentes, 59 restrições validadas e novos builds em execução. [Evidência](organicat/evidencias/fechamento-funcional-kiri.json).
- [ ] Aceite integrado incluindo acesso autenticado, mídia, rotinas, recuperação, envio e cobrança.
- [x] Pauta aprovada do dia ligada ao roteiro com fontes, revisão e campanha. Primeiro uso Profissional sem peças nem receitas anteriores conferido até a fila.
- [x] Regras de lead por palavra-chave e resposta com texto aprovado, verificação do perfil social e revogação.
- [x] Refinamento de intenção por provedor e modelo explícitos. Testes com substitutos locais, sem chamadas externas.
- [x] 69 testes focados, builds e registro das quatro rotinas de piloto e comércio no Inngest.
- [ ] Homologar envio, duplo opt-in por e-mail, refinamento e roteiro com credenciais reais. D12 continua aberta para os conectores de vendas.

[Resultados e limites](organicat/evidencias/revisao-muse-kiri.json). Os registros históricos abaixo preservam a situação de cada entrega.

## Histórico

- 28/12/2026 · Fase 9 implementada localmente na VM (admin ops/cupons/impersonação auditada/anti-abuso, consentimentos versionados/exclusão com tombstone, health/alertas/logs redigidos, compose/Caddy/backup/restore/launch checklist, rascunhos legais pt-BR). Migrações aditivas não aplicadas; testes focados 22+14 aprovados; deploy/backup reais, Asaas, OAuth, jurídico e aceite integrado abertos. [Entrega e limites](organicat/FASE-9-KIRI.md).

- Preparação documental sobre a revisão acima. Nenhuma execução de cenário de produto nesta entrega. Próxima atualização prevista após o primeiro ensaio no Kiri.

- 27/12/2026 · Revisão das alterações recentes no Kiri. [Relatório e checkboxes de validação](organicat/FASE-1.md). F1-02 segue parcial até aceite completo de cadastro/convite e operação persistente.

Validação desta revisão
- [x] Cadastro com trial sem cartão e recusa de reutilização por alias em PostgreSQL descartável no Kiri.
- [x] Suítes selecionadas de cobrança, permissões e telas aprovadas, incluindo 294 testes de pagamentos/liveness.
- [ ] Homologação com Asaas Sandbox e webhooks HTTPS.
- [x] Migração no banco persistente, com backup restaurado em banco descartável.
- [x] Builds de produção do backend e frontend.
- [x] Typecheck do backend, frontend e provedores.
- [x] Tipagem dos novos testes de checkout aprovada.
- [x] API e navegador da aplicação compilada, incluindo trial, preço em real e somente leitura.

- [x] Integrações locais, 280 casos PostgreSQL e dois Qdrant aprovados. Runner estabilizado e reconferido com migração, cadastro e exportação.
- [x] Dois testes Redis e 12 de Chromium/FFmpeg aprovados.
- [x] Aplicação reiniciada com artefatos finais de produção, API e frontend em HTTP 200.
- [x] Lotes gerais dos oito pacotes executados e arquivos com falhas corrigidos e reexecutados. Detalhes e casos ignorados em [FASE-1-KIRI](organicat/FASE-1-KIRI.md).
- 27/12/2026 · Migração persistente, builds, typechecks e testes locais concluídos no Kiri. Fase 1 permanece aberta para homologação Asaas e decisões comerciais já registradas.

- 28/12/2026 · Fase 2 implementada localmente. [Entregas, validações e pendências](organicat/FASE-2-KIRI.md). Por orientação do usuário, implementar blocos completos e consolidar testes ao final; repetir apenas falhas justificadas.

- 28/12/2026 · Fase 3 implementada no Kiri. Builds aprovados, migração comercial da marca aplicada e aplicação reiniciada. [Evidência mínima](organicat/evidencias/fase-3-kiri.json). Suítes completas e aceite visual mantidos para o fechamento integrado por orientação do usuário.

- 28/12/2026 · Fase 4 implementada no Kiri. [Estado de execução](organicat/evidencias/fase-4-kiri.json) e [verificação mínima da migração](organicat/evidencias/fase-4-migracao.json). Testes completos e homologação real das quatro redes permanecem abertos.

- 28/12/2026 · Fase 5 aplicada no Kiri. [Execução](organicat/evidencias/fase-5-kiri.json) e [conferência mínima isolada](organicat/evidencias/fase-5-nucleo.json). Nenhuma coleta externa ou análise paga executada. Aceite completo permanece no fechamento integrado.

- 28/12/2026 · Fase 6 aplicada no Kiri. [Execução final](organicat/evidencias/fase-6-kiri.json) e [conferência mínima isolada](organicat/evidencias/fase-6-nucleo.json). Banco descartável removido; fixtures do fluxo mínimo limpas. Testes completos e homologação multimídia permanecem para o fechamento integrado. Fase 7 não iniciada (superado: implementada depois, ver abaixo).

- 28/12/2026 · Fase 7 implementada localmente no Kiri a partir do código iniciado no PC (backend, migração aditiva, aba do piloto e testes focados do núcleo). Migração ainda não aplicada no banco persistente; aceite integrado, builds completos, OpenAPI e homologação com provedores/redes permanecem abertos. [Entrega e limites](organicat/FASE-7-KIRI.md).

- 28/12/2026 · Fase 8 implementada localmente no Kiri (CRM/inbox, páginas/QR/UTM/A/B, importação manual de vendas, automação por prioridade, painel, agência/portal/PDF/personalização; migração aditiva não aplicada, testes focados do núcleo aprovados). Aceite integrado, builds, OpenAPI e conectores reais permanecem abertos. [Entrega e limites](organicat/FASE-8-KIRI.md). Fase 9 não iniciada (superado: implementada depois, ver Fase 9 acima).

- 28/12/2026 · Auditoria top-10 itens 9–10 (schema/infra). Item 9 feito localmente, migração **não aplicada**: FK `brandId → AIBrandProfile ON DELETE CASCADE` + índice `brandId` nos 9 modelos de piloto/comércio (PilotOperation, CrmContact, CrmInteraction, SalesPage, AbExperiment, SaleRecord, AutomationRule, AgencyPortalLink, BrandPersonalization), migração aditiva `20261228230000_brand_fk_pilot_commerce` com FKs `NOT VALID` (órfãos pré-existentes não travam o deploy nem são apagados pela migração; resolver por decisão do operador e rodar os `VALIDATE CONSTRAINT` do cabeçalho da migração após aplicar). Excluir marca apaga CRM/vendas/portal e a operação do piloto na mesma transação. Schema validado com Prisma 6.5.0 emprestado; guards destrutivo/timestamp aprovados. Item 10 **bloqueado neste ambiente** (sem pnpm/`node_modules`; install barrado pela trust policy — não enfraquecer `trustPolicy: no-downgrade`): drift confirmado — `pnpm-lock.yaml` sem `@postmill-ai/provider-asaas` (dep workspace nova em `apps/backend`) e `openapi.yml` sem as 39 rotas `/commerce/*`, `/public/commerce/*` e `/pilot/*`. Comandos exatos no ambiente com pnpm 10.34.4: `pnpm install --lockfile-only` (se a trust policy barrar, adicionar `trustPolicyExclude` exato `name@version` revisado em `pnpm-workspace.yaml`), depois `pnpm install --frozen-lockfile` para confirmar; `pnpm run prisma-generate`; e `DATABASE_URL=… REDIS_URL=… JWT_SECRET=… pnpm run build:backend && pnpm run openapi:generate`, conferindo com `pnpm run openapi:generate -- --check` (gate já existe em `boot-guard.yml`). Não editar `openapi.yml` à mão.

- 28/12/2026 · Correções top-10 da auditoria completa: itens 1–9 implementados localmente (checkout idempotente, gate de flags na API, cancelamento idempotente D08, TRIAL_SIGNAL_SALT fail-closed/HMAC, Asaas config completa, consentimento/tracking LGPD, custos por marca/portal mínimo, piloto pt-BR + botão Ativar, FK brandId cascade migração não aplicada); item 10 (lockfile/OpenAPI) bloqueado neste ambiente com comandos registrados. Double opt-in de leads públicos e geração do TRIAL_SIGNAL_SALT de produção pendentes. Detalhes em organicat/AUDITORIA-COMPLETA-2026-12-28.md § Status.

- 28/12/2026 · Altos restantes da auditoria corrigidos localmente (billing H7/H8, canais A1–A3, piloto/produção H1–H5, comércio H4/H5 + HTTPS no catálogo, frontend H3, schema hardening/índices); migrações 20261229110000–20261229140000 escritas e não aplicadas. Restam lockfile/OpenAPI, médios/baixos e performance. Detalhes em organicat/AUDITORIA-COMPLETA-2026-12-28.md § Status dos altos restantes.
- 28/12/2026 · Médios da auditoria, frente schema/docs (D): FKs de IDs soltos (M2), `productionKey` único por organização (M6), CHECKs/índices P2 (M7), guard mesclando `@CheckPolicies` de classe (D-05) e consistência de docs F7–F9 (REGISTROS/PLAYBOOK/ACEITE/CHANGELOG, decisões vencidas + D14 anual, banners de histórico, evidências F7/F8); migrações 20261229161000–20261229161200 escritas e não aplicadas. Decisões abertas: FKs compostas de tenant (M1), retenção de ledgers (M4), `createdById` FK, duplicados com NULL e gate de plano F5–F8 (D06). Lockfile/OpenAPI seguem bloqueados neste ambiente.
- 28/12/2026 · Médios da auditoria, frentes A–C: A billing/auth M1–M16 + A1–A5 corrigidos (adiados, decisão/conta do João: plano anual, cotas D06, sandbox Asaas); B canais M1–M12 + piloto/produção M1–M7 corrigidos (adiados: gate de plano do research, formato das flags de truncamento na API, precificação de provedores); C comércio M2–M12 + frontend M4–M12 corrigidos (adiados: ballot-stuffing nos testes A/B, retenção/double opt-in, i18n completa). Migrações escritas e não aplicadas; testes só focados, em ambiente emprestado.
- 28/12/2026 · Fechamento do pass de médios da auditoria (frentes A–D; D registrada acima): base deduplicada de ~70 médios, 72 IDs tratados antes da deduplicação entre frentes — maioria corrigida localmente na VM, sem push/PC; subitens adiados das quatro frentes listados em organicat/AUDITORIA-COMPLETA-2026-12-28.md § Status dos médios e não contam como corrigidos. Restam lockfile/OpenAPI (ambiente), ~50 baixos, resíduos de performance, aplicar migrações, builds/suítes/aceite no PC e homologações externas.
- 28/12/2026 · Baixos/info da auditoria atacados nas frentes A–D (billing/auth, canais/piloto/produção, comércio/frontend, schema/docs): itens viáveis corrigidos localmente na VM, migrações 20261229220000/221000/230000 escritas e não aplicadas, testes focados aprovados. Com isso a auditoria fecha nos níveis tratáveis localmente (top-10 9/10, altos, performance, maioria dos médios, baixos viáveis). Restam lockfile/OpenAPI, aplicar migrações + prisma generate, builds/suítes/aceite no PC, homologações externas e decisões do João. Detalhes em organicat/AUDITORIA-COMPLETA-2026-12-28.md § Status dos baixos/info.

- 28/12/2026 · Decisões D15–D19 do João aplicadas localmente na VM (frentes de código concluídas; docs em REGISTROS/PLAYBOOK/LANCAMENTO): anual 10× o mensal desbloqueado desde o lançamento (encerra D14), Agência 3.000 / Agência+ 10.000 posts/mês, gates Inteligência (F5) + Piloto (F7) desde o Profissional e Estúdio (F6) + visão de agência multicliente (F8) desde o Agência (núcleo comercial de marca única nos planos inferiores), retenção de 90 dias pós-cancelamento com purge + `LegalHold` + double opt-in obrigatório (token hasheado, 72h), páginas públicas forçadas em pt-BR com declaração no README/legal. Migrações escritas e não aplicadas; nada copiado para o PC. Pendências/bloqueios: Asaas sandbox (sem conta), reviews OAuth, VPS/domínio, jurídico, `TRIAL_SIGNAL_SALT` de produção, lockfile/OpenAPI, aplicar migrações, builds/suítes/aceite integrado no PC e a própria cópia VM→PC.

- 28/12/2026 · Cópia das Fases 7–9 localizada no PC. Corrigidos erros de compilação, histórico das migrações, deduplicação por receita, acesso a dados do piloto, autorização de retomada e validação do ambiente. [Evidência no Kiri](organicat/evidencias/revisao-muse-kiri.json).

- 28/12/2026 · [Atualização funcional no Kiri](organicat/evidencias/fechamento-funcional-kiri.json). Novos builds ativos, banco persistente atualizado de 152 para 177 migrações. Mantidas as 6 organizações e os 368 posts.
