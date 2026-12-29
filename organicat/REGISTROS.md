# Decisões, riscos e registros de trabalho

[Estado](../projectstate.md) · [Playbook](../PLAYBOOK.md) · [Aceite](ACEITE.md)

## Revisão de 29/12/2026 · [Kiri](evidencias/validacao-pull-kiri.json)

- **Banco · resolvido.** Recuperados os três SQL originais a partir do Kiri. O índice final é composto por organização e chave de produção. A proteção antiga de publicações não foi reaplicada a posts atuais. Em instalações anteriores a essa proteção, parar os workers e guardar os erros originais antes de migrar. [Resultado do ensaio e atualização](evidencias/migracao-regressao-kiri.json).
- **Acesso administrativo · resolvido.** A migração cria a tabela e o índice sem alterar usuários. O Kiri continua sem superadmin. Uma concessão futura exige proprietário identificado explicitamente e registro da operação.
- **Canais · corrigido em código.** A configuração vinculada ou a primária habilitada da organização precede os apps do banco da plataforma e do ambiente. A renovação distingue o ID da integração do ID comercial da Meta. A reconexão real depende das contas externas.
- **Aceite · QA.** Separar falhas reais de interface das dependências de idioma, mídia e rede na execução do Chromium. Repetir na revisão corrigida e manter as homologações externas abertas.

## Decisões vigentes

- D01 · Usar o fork Postmill, mudanças isoladas, documentação e auditoria antes do código. Kiri exclusivamente no desenvolvimento local.
- D02 · Mensalidade fixa em BRL, trial de 14 dias sem cartão, Asaas, cinco dias de graça para inadimplência, sem apagar dados por expiração.
- D03 · BYOK opcional e manual independente de IA. Sem cobrança de geração pela plataforma. Orçamento voluntário e visibilidade de uso.
- D04 · Atender todos os públicos do playbook, incluindo agências e faceless. Autonomia completa mediante ativação, com opção de aprovação e pausa.
- D05 · Marca de trabalho Organicat, pt-BR, preservação da licença e oferta do código correspondente.
- D08 · Política de troca de plano aprovada pelo João em 27/12/2026 ("A política de troca de plano está boa assim"): upgrade com cobrança proporcional imediata e plano novo só após o pagamento; downgrade vale da próxima cobrança, sem crédito; sem reembolso do não usado; no trial, trocar de plano não cobra nada até a primeira cobrança. Implementada em F1-08 (ver FASE-1.md); flags Asaas ligam só após homologação sandbox (F1-06). A D08 segue aberta apenas para data do aviso prévio, hora de corte, add-ons e meios recorrentes.
- D06a · Recursos por plano conforme o catálogo implementado, decisão do João em 26/12/2026 ("Deixa como esta e melhore o playbook"): webhooks desde o Essencial (cotas 1/5/20, Agência+ sem limite prático no catálogo), campanhas/aprovação/API/MCP desde o Profissional, link externo de aprovação e PDF desde o Agência, com herança pelos planos superiores. API/webhooks não sobem para o Agência+. Complementada em 28/12/2026 por D16 (posts/mês) e D17 (gates F5–F8); a D06 segue aberta só para exportações, marcas e recursos do trial.
- D15 · Plano anual desde o lançamento, decisão do João em 28/12/2026: anual = 10× o mensal (Essencial R$ 490, Profissional R$ 1.490, Agência R$ 3.990, Agência+ R$ 7.990/ano), desbloqueado na UI/catálogo (`pricing.ts`). Resolve e encerra a D14; vender anual continua dependendo da homologação Asaas sandbox (F1-06), não de nova decisão de preço.
- D16 · Posts/mês de Agência e Agência+, decisão do João em 28/12/2026: Agência 3.000 e Agência+ 10.000 posts/mês (Essencial 100, Profissional 1.000 inalterados), no catálogo `pricing.ts`. Resolve a parte de posts/mês da D06; exportações, marcas e recursos do trial seguem abertos na D06.
- D17 · Gates por plano das Fases 5–8, decisão do João em 28/12/2026, estendendo a D06a: Inteligência (F5) e Piloto automático (F7) desde o Profissional; Estúdio (F6) e visão de agência multicliente (F8) desde o Agência; herança pelos planos superiores. O núcleo comercial de marca única da F8 (CRM, páginas de venda, importação de vendas) permanece nos planos inferiores — o gate do Agência é a visão multicliente, não o comércio em si. Resolve a parte de piloto/gates da D06.
- D18 · Retenção pós-cancelamento e double opt-in obrigatórios, decisão do João em 28/12/2026: dados da organização retidos por 90 dias após o cancelamento e depois expurgados (purge), com `LegalHold` ativo suspendendo o expurgo da organização (fail-closed se a tabela não estiver aplicada); double opt-in obrigatório para leads/contatos, com token de confirmação guardado só como hash e validade de 72h. Implementado localmente na VM (migrações escritas, não aplicadas). Resolve a parte de retenção da D06 e a parte de retenção da D13; bases LGPD, encarregado e revisão jurídica seguem na D13/LANCAMENTO.
- D19 · pt-BR somente no lançamento, decisão do João em 28/12/2026, concretizando a D05: páginas públicas forçadas em português brasileiro (sem troca de idioma nessas superfícies), declarado no README e nos rascunhos legais em `organicat/legal/`. Outros idiomas ficam para depois do lançamento, sem compromisso de prazo.

## Decisões pendentes

| ID | Questão | Resolver antes de | Evidência para decidir |
|---|---|---|---|
| D06 (restante) | Exportações, marcas e recursos do trial — posts/mês (D16), gates/piloto (D17) e retenção (D18) decididos em 28/12/2026 | Antes de vender com essas cotas | Custo de render, dados e armazenamento por cenário |
| D07 | Contar post por destino ou peça, assento do dono, ciclo da cota e unidade de GB | F1 limites | Regras originais e exemplos de cobrança |
| D08 (restante) | Data do aviso prévio, hora de corte, add-ons e meios recorrentes — proporcionalidade/créditos/estornos decididos em 27/12/2026, ver decisões vigentes | F1 sandbox | Casos financeiros conciliados |
| D09 | Logo final, domínio, remetente, links e política do portal personalizado | F3 identidade | Aprovação visual e configuração disponível |
| D10 | Fornecedores de dados, licenças, orçamento e mercados do radar | F5 radar | Cobertura e custo por fonte |
| D11 | Receitas iniciais, modelos, limites de revisão e custo de infraestrutura | F6 e F7 | Amostras reais e comparação humana |
| D12 | Conectores comerciais iniciais e regra de atribuição | F8 | Demanda, APIs e pedido de teste |
| D13 (restante) | VPS, recuperação, alertas, termos e privacidade — retenção decidida em 28/12/2026 (D18) | F9/lançamento | Ensaio de restauração e revisão especializada |

Ao decidir, registrar data, responsável, opções, justificativa, impacto, documentos atualizados e condição de revisão. Manter histórico em vez de sobrescrever decisões antigas.

Estado em 28/12/2026 (auditoria de docs D-10): os prazos "resolver antes de" de D06, D07, D09, D10, D11 e D12 já passaram com as fases implementadas localmente — nenhuma foi registrada como adiada conscientemente com mitigação; seguem **abertas e vencidas**, aguardando decisão do João, e o comportamento atual do código não é a decisão. Fatos que estreitam o escopo sem decidir: D12 — a Fase 8 foi implementada só com importação manual CSV/JSON, nenhum conector comercial foi conectado; D09 — identidade provisória em uso, logo/domínio/remetente finais pendentes; D06 — posts/mês de Agência/Agência+ (D16), gates F5–F8 (D17), retenção/double opt-in (D18), anual (D15, encerrando a D14) e pt-BR no lançamento (D19) foram decididos pelo João em 28/12/2026 e implementados localmente na VM; seguem abertas e vencidas D06 (restante: exportações, marcas, trial), D07, D09, D10, D11 e D12.

## Riscos abertos

| Risco | Acompanhamento | Condição de encerramento |
|---|---|---|
| Motor local indisponível ou versão incompatível | Engenharia, F0 | Ambiente Kiri reproduzido |
| Modo self-host ou fallback STARTER contorna leitura | Backend, F1 | Bloqueio testado em UI, API e jobs |
| Espera de aprovação e restrições de redes | Integrações, F4 | Provas por rede e capacidades comunicadas |
| Custos variáveis ou licença ausente | Produto, F5–F7 | Limites reais e direitos verificados |
| Duplicação de cobrança ou post | Engenharia, F1 e F4 | Ensaio concorrente e conciliação comprovada |
| Marca, chave ou contato exposto | Segurança, transversal | Isolamento, revogação e revisão dos registros |
| Backup sem capacidade de recuperação | Operação, F9 | Restauração independente aceita |

## Modelos para copiar por entrega

Armazenar evidência bruta privada fora do repositório público. Versionar apenas resumo sanitizado com referência segura. Nunca colar dados de clientes, chaves, cookies ou links de acesso.

### Especificação de alteração

- ID, responsável, data, ramo, situação atual e objetivo do usuário.
- Reaproveitamento verificado, lacuna, escopo e exclusões.
- Telas, estados, traduções, regras de acesso, entradas, saídas e falhas.
- Dados, migrações, jobs, custo, eventos, telemetria e reversão.
- Casos de aceite, massa de teste e dependências.

### Execução ou homologação

- ID e subcaso, data, revisão, responsável e ambiente.
- Tipo de prova: inspeção, simulação, banco, navegador, sandbox ou real.
- Fornecedor, versão, documento oficial consultado, escopo, pré-condições e custos autorizados.
- Comando ou passos, resultado esperado, observado e efeitos externos.
- Sucessos, falhas, ignorados, bloqueios, evidência sanitizada e limpeza.
- Veredito, defeito associado e data de nova validação.

### Defeito ou bloqueio

- ID, severidade, entrega afetada, primeira revisão conhecida e impacto.
- Menor reprodução, esperado, observado, frequência e referência de evidência.
- Contenção, responsável, dependência, próximo passo e teste de regressão.

### Fechamento de fase

- Fase, período, revisão entregue, o que mudou e como testar.
- Variáveis novas por nome, finalidade e obrigatoriedade, sem valores sensíveis.
- Migrações, implantação, retorno e documentação atualizada.
- Testes executados por camada e links para evidências, pendências e riscos.
- Decisão de prosseguir ou bloquear, responsável e próxima ação.

## 28/12/2026 · Execução Fase 2 e desenvolvimento em blocos

Implementação local no Kiri, sem publicação e sem geração paga. Evidências e limitações em [FASE-2-KIRI.md](FASE-2-KIRI.md). Aceite amplo permanece aberto. O usuário orientou concluir a criação antes dos testes consolidados para reduzir tokens; repetir apenas falhas e manter verificações imediatas dos riscos críticos. Asaas segue adiado. Chaves BYOK são dependência externa da homologação e da copy real.

## 28/12/2026 · Fase 3 no Kiri

Escopo F3-01 a F3-05 implementado localmente. [Registro](FASE-3-KIRI.md). Logo final, cores, domínio, remetente e documentos do operador continuam dependentes de D09. Aplicação usa a identidade provisória, sem alegar aprovação. Novas ofertas entram na IA somente após confirmação e dentro da validade. Testes completos ficam no fechamento integrado; esta etapa faz compilação e inicialização, sem chamadas pagas ou publicação externa.

## 28/12/2026 · Fase 4 no Kiri

Implementação de revisões, aprovações, ledger e painel de operação. [Registro](FASE-4-KIRI.md). Migração conferida em banco isolado, sem chamadas externas. Builds de produção, aplicação das duas migrações e inicialização local concluídos; testes completos mantidos para o fechamento integrado. Contas OAuth, revisões dos aplicativos e HTTPS público continuam como dependências de F4-01/F4-02.

## 28/12/2026 · Fase 5 no Kiri

[Implementação e limites](FASE-5-KIRI.md). Migração aditiva, builds e conferência mínima em banco descartável concluídos, sem chamadas externas. Custo e direitos de fontes continuam declarados até homologação. Pautas são propostas para produção; nenhum envio é agendado por esta etapa. Testes completos permanecem no fechamento integrado.

## 28/12/2026 · Fase 6 no Kiri

[Estúdio e produção em lote](FASE-6-KIRI.md). Implementação local com receitas, storyboard, acervo/licenças, documentos nativos, voz opcional, versões, exportação e rascunho único na agenda. Migração aditiva aplicada. Testes completos ficam para o fechamento. Operador fornece chaves/vozes, custos autorizados e licenças; publicação depende das contas/apps da Fase 4. Vídeos acima de 180 segundos exigem ampliação técnica e a sincronização atual é por cena com conferência humana. Asaas e decisões de identidade/legal anteriores permanecem pendentes.

## 28/12/2026 · Fase 7 no Kiri (registro retroativo, auditoria D-09)

[Implementação e limites](FASE-7-KIRI.md). Piloto automático por marca com políticas, simulação obrigatória, reserva de verba atômica, revisão de qualidade e aprendizado medido. Migração aditiva escrita e **não aplicada**; testes focados do núcleo aprovados (23); sem aceite integrado, builds completos, OpenAPI, chamada paga ou publicação. Limites: regra visual acionada manualmente (sem editor visual de automações), tetos em janelas UTC, IA de revisão depende de BYOK/tarifa declarada.

## 28/12/2026 · Fase 8 no Kiri (registro retroativo, auditoria D-09)

[Implementação e limites](FASE-8-KIRI.md). Comunidade, CRM, páginas de venda com QR/UTM/A/B, importação manual de vendas, automações locais, painel, agência/portal/PDF/personalização. Migração aditiva escrita e **não aplicada**; testes focados do núcleo aprovados (14); sem aceite integrado, builds, OpenAPI, conector comercial real ou envio de mensagens. Dado ausente é `null` ("sem dados"), nunca zero. Conectores seguem em D12.

## 28/12/2026 · Fase 9 na VM (registro retroativo, auditoria D-09)

[Implementação e limites](FASE-9-KIRI.md) e [checklist de lançamento](LANCAMENTO.md). Operação admin/anti-abuso, privacidade/exclusão, observabilidade, deploy/backup/restore como exemplos e rascunhos legais pt-BR. Migrações aditivas escritas e **não aplicadas**; nada deployado — VPS, domínio, Asaas, OAuth, jurídico e aceite integrado seguem abertos (D13).

## 28/12/2026 · Decisões D15–D19 aplicadas localmente (VM)

João decidiu, uma a uma: anual 10× o mensal desde o lançamento (D15, encerra D14); Agência 3.000 / Agência+ 10.000 posts/mês (D16); Inteligência e Piloto desde o Profissional, Estúdio e visão de agência multicliente desde o Agência, núcleo comercial de marca única nos planos inferiores (D17); retenção de 90 dias pós-cancelamento com purge, `LegalHold` e double opt-in obrigatório com token hasheado de 72h (D18); pt-BR somente no lançamento, páginas públicas forçadas e declaração no README/legal (D19). Frentes de código concluídas localmente na VM; migrações escritas e **não aplicadas**, sem cópia para o PC, builds/suítes/aceite integrado pendentes. Bloqueios de lançamento inalterados: Asaas sandbox, reviews OAuth, VPS/domínio, jurídico, `TRIAL_SIGNAL_SALT` de produção, lockfile/OpenAPI. Ver [LANCAMENTO.md](LANCAMENTO.md).

## 29/12/2026 · Domínio temporário para OAuth/páginas legais

João escolheu usar **organicat.memly.site** por enquanto (subdomínio de domínio dele na Cloudflare) para criar os apps OAuth em modo de desenvolvimento, testar callbacks e publicar provisoriamente as páginas legais (landing, /termos, /privacidade, /exclusao-de-dados, /dpa — site estático no Cloudflare Pages, projeto `organicat-legal`, a partir dos rascunhos em `legal/`, ainda sujeitos a revisão jurídica e com campos entre colchetes a preencher). **Não submeter reviews** (Meta/TikTok/Google) com o domínio temporário: registrar **organicat.com.br** (disponível na consulta ao Registro.br em 29/12/2026) antes da submissão, para não refazer redirect URIs e reviews.
