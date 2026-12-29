# Matriz de aceite

[Estado](../projectstate.md) · [Método de teste](TESTES.md) · [Modelo de execução](REGISTROS.md)

Cada linha define um cenário mínimo. Marcar somente após passar todos os subcasos aplicáveis e adicionar o caminho do registro ao final da linha. Identificar separadamente simulado, sandbox e real. Casos bloqueados ficam em aberto. Em funcionalidades herdadas, rodar antes e depois. Acrescentar casos de regressão quando surgir um defeito.

## 0 · Auditoria do fork no Kiri

- [x] **F0-01 · Ambiente isolado** — Registrar contexto, versões, portas, migrações e resposta da interface, API, Redis e painel de jobs. Reiniciar e recuperar o mesmo dado. [Prova](FASE-0.md)
- [x] **F0-02 · Leitura da base** — Cruzar inventário com registros efetivos. Documentar divergências por caminho, incluindo páginas condicionais, modais e fluxos fora do menu. [Prova](FASE-0.md)
- [~] **F0-03 · Cadastro e navegação** — Percorrer todas as linhas do inventário com papéis aplicáveis, desktop e celular. Registrar ação, resultado, idioma, console e rede. [Kiri 29/12](evidencias/validacao-pull-kiri.json)
- [x] **F0-04 · Diagnóstico de regressões** — Guardar comandos, revisão, contagens, falhas reproduzíveis e casos ignorados. Separar problemas do ambiente dos defeitos do fork. [Prova](FASE-0.md)
- [ ] **F0-05 · Relatório de entrada** — Entregar matriz funciona, quebrado, inglês, ausente e bloqueado. Associar risco, reprodução, responsável e decisão de reaproveitamento. Resolver bloqueadores do próximo ciclo.

## 1 · Assinaturas e permissões comerciais

- [ ] **F1-01 · Catálogo único** — Comparar tela, API, banco e checkout em centavos. Alterar preço de teste em um lugar e verificar propagação sem alterar faturas antigas.
- [~] **F1-02 · Trial sem cartão** — Com relógio controlado, verificar início, instante anterior ao fim e fim exato. Repetir cadastro e convite. Sem extensão indevida. [Kiri 29/12](evidencias/validacao-pull-kiri.json)
- [ ] **F1-03 · Limites concorrentes** — Testar limite menos um, limite e duas criações simultâneas pela UI e API. Apenas uma vaga pode ser ocupada. Importações históricas não devem consumir posts.
- [ ] **F1-04 · Recursos do plano** — Validar acesso de cada plano com usuário autorizado e com papel insuficiente, incluindo chamadas diretas e trabalhos em fila.
- [ ] **F1-05 · Asaas** — Em sandbox testar separadamente Pix, boleto e cartão. Conferir cliente, organização, vencimento, valor, fatura e renovação. Registrar as exigências de cada modalidade.
- [ ] **F1-06 · Eventos financeiros** — Enviar evento inválido, duplicado simultâneo, atrasado e fora de ordem. Simular consulta indisponível e nova entrega. Uma transição válida e nenhum crédito cruzado.
- [ ] **F1-07 · Inadimplência** — Falhar cobrança e repetir evento. Conferir uma notificação por marco e prazo original. No limite suspender. Pagar em atraso e verificar restauração automática uma vez.
- [ ] **F1-08 · Mudança de plano** — Mudar no meio do ciclo, validar cálculo em centavos, arredondamento, data efetiva e reconciliação. Repetir pedido sem nova cobrança.
- [ ] **F1-09 · Cancelamento e retorno** — Cancelar, desfazer antes do fim, cancelar outra vez, expirar e reativar após pagamento. Comparar IDs e conteúdo antes e depois.
- [ ] **F1-10 · Somente leitura** — Expirar durante geração e entre agenda e envio. Verificar UI, API, agente, aprovação externa e jobs. Permitir leitura, gestão de pagamento e direitos de dados sem republicar atrasados.

## 2 · Identidade, acesso e BYOK

- [ ] **F2-01 · Organizações e equipes** — Usar duas organizações e duas marcas. Trocar contexto e revogar membro durante sessão. Nenhuma leitura, mídia, ação ou cache indevido.
- [ ] **F2-02 · Onboarding opcional** — Sem chave criar, aprovar, agendar e publicar com canal simulado. Ações de IA explicam como conectar. Zero chamadas pagas.
- [ ] **F2-03 · Configuração de IA** — Testar OpenAI, Anthropic, Gemini, OpenRouter, fal, Replicate e ElevenLabs com resposta válida, inválida, sem saldo, limite e indisponibilidade. Exibir erros em português.
- [ ] **F2-04 · Proteção de chaves** — Usar segredo sintético identificável. Inspecionar persistência, respostas, logs, telemetria, filas e exportação. Após envio inicial não retornar segredo. Revogação impede nova chamada.
- [ ] **F2-05 · Uso transparente** — Conferir modelo, unidade, custo estimado ou desconhecido e organização. Repetir evento sem duplicar uso. Sem venda de créditos ou bloqueio por tokens.

### Execução local da Fase 2 em 28/12/2026

- [x] Implementação dos cinco itens disponível no Kiri, sem nova migração.
- [x] Casos simulados dos sete provedores e integrações PostgreSQL selecionadas aprovados.
- [x] Builds de produção e verificações de tipagem executadas aprovados.
- [ ] Aceite conjunto no navegador e auditoria das demais superfícies.
- [ ] Homologação com chaves reais e copy controlada.

Os cinco critérios acima permanecem abertos até o aceite completo. [Escopo e pendências](FASE-2-KIRI.md).

## 3 · Experiência brasileira e marcas

- [ ] **F3-01 · Marca própria** — Inspecionar login, aplicação, metadados, ícones, mensagens, PDF, portal externo e e-mails. Preservar atribuições e licença.
- [ ] **F3-02 · Localização** — Percorrer rotas e estados vazios, carregando e falhos. Conferir reais, datas, plural, acentos, fuso por marca e virada de dia.
- [ ] **F3-03 · Página pública** — Comparar preços e disponibilidade reais. Navegar com teclado e celular. Links de termos, privacidade e fonte da revisão publicada devem abrir.
- [ ] **F3-04 · Memória da marca** — Alterar preço, apagar preferência e mudar marca. Confirmar que novo roteiro usa apenas versão ativa e não inventa benefício.
- [ ] **F3-05 · Templates brasileiros** — Criar para restaurante, clínica ou estética, imobiliária, e-commerce, infoproduto e serviço local. Substituir marca e exportar sem texto cortado.

Implementação local F3-01 a F3-05 registrada em [FASE-3-KIRI.md](FASE-3-KIRI.md). Os critérios acima continuam abertos; testes completos e inspeção dos seis nichos serão feitos no fechamento integrado.

## 4 · Canais, calendário e aprovações

- [ ] **F4-01 · Aplicativos OAuth** — Em cada rede da matriz registrar autorização, recusa, reconexão, revogação e revisão pública. Validar callback da organização correta.
- [ ] **F4-02 · Publicação real controlada** — Com contas de teste autorizadas agendar por rede e confirmar horário, identificador remoto, conteúdo e remoção de teste quando cabível.
- [ ] **F4-03 · Agenda e campanhas** — Editar horário e cancelar enquanto há job antigo. Validar fuso, anexos, capa, legenda e limites distintos. Só a versão vigente entra na fila.
- [ ] **F4-04 · Aprovação externa** — Abrir link válido, expirado e revogado. Aprovar duas vezes em paralelo. Nova edição invalida aprovação. Somente a versão aprovada entra uma vez.
- [ ] **F4-05 · Publicação segura** — Injetar evento duplicado, queda após aceite remoto, tempo esgotado e falha parcial. Comparar diário remoto com banco. Não repetir destino aceito ou incerto.
- [ ] **F4-06 · Saúde e avisos** — Expirar credencial, simular falha permanente e recuperar. Confirmar aviso visível em português, ação de reconexão e histórico sem segredo.

Implementação local registrada em [FASE-4-KIRI.md](FASE-4-KIRI.md). A verificação mínima da migração não encerra estes critérios; aceite integrado e homologação externa continuam abertos.

## 5 · Inteligência e estratégia

- [ ] **F5-01 · Radar** — Importar referências autorizadas, indisponíveis e repetidas. Registrar origem, janela e permissão. Sem fonte utilizável recorrer ao acervo próprio.
- [x] **F5-02 · Concorrentes** — Comparar vídeos com mesma idade e formato. Exemplo 48 mil contra mediana 8 mil resulta em 6 vezes. Histórico insuficiente fica sinalizado. [Kiri 29/12](evidencias/validacao-pull-kiri.json)
- [ ] **F5-03 · Banco de ideias** — Descartar tendência incompatível ou já abordada. Explicar seleção e guardar fontes sem copiar mídia de terceiros.
- [ ] **F5-04 · Estratégia** — Gerar sete dias por marca com orçamento, datas locais e sazonalidade. Preservar publicações fixadas, aprovações e edições manuais.

Implementação local em [FASE-5-KIRI.md](FASE-5-KIRI.md). Conferência mínima não encerra os critérios; cobertura externa, qualidade editorial e aceite integrado ficam pendentes para o fechamento.

## 6 · Estúdio e produção em lote

- [ ] **F6-01 · Receitas** — Reutilizar receita faceless e outra de produto. Conferir identidade por série e versões independentes, sem exigir apresentador.
- [ ] **F6-02 · Roteiro e cenas** — Editar uma frase, revisar etapas e reabrir projeto. Duração, referências e cenas afetadas devem ser recalculadas.
- [ ] **F6-03 · Mídia e composição** — Simular falta ou revogação de licença e material inconsistente. Bloquear uso indevido e permitir troca de uma cena sem regenerar o restante.
- [ ] **F6-04 · Voz e legendas** — Gerar voz com chave própria em ensaio aprovado. Verificar pronúncia, pausas, volume, sincronismo, contraste e áreas seguras no celular.
- [ ] **F6-05 · Renderização** — Gerar imagem e vídeo curto com voz e legenda. Reiniciar render, revisar arquivo final, reabrir camadas e encaminhar versão aprovada ao calendário uma vez.
- [ ] **F6-06 · Outros formatos** — Transformar trecho autorizado em peças editáveis. Validar contexto, enquadramento, direitos, proporção e adaptação por canal.
- [~] **F6-07 · Produção em lote** — Solicitar 30 peças, aprovar parte, interromper e retomar. Conferir progresso individual, nenhuma geração dupla e histórico de custos. [Kiri 29/12](evidencias/validacao-pull-kiri.json)

Nota de implementação (28/12/2026): Fase 6 entregue localmente, migração aplicada no Kiri e testes focados aprovados; critérios acima seguem abertos até o aceite integrado. Ver [FASE-6-KIRI](FASE-6-KIRI.md).

## 7 · Piloto automático e agente

- [ ] **F7-01 · Autonomia** — Combinar contas com políticas diferentes. Exigir aprovação quando houver conflito e manter tarefas manuais fora da automação.
- [ ] **F7-02 · Orçamento** — Concorrer por última verba, simular tarifa ausente e resposta perdida. Não exceder verba autorizada em reservas nem pagar de novo sem conciliar.
- [ ] **F7-03 · Controle de qualidade** — Usar legenda cortada, imagem defeituosa, fonte ausente e oferta vencida. Corrigir localmente ou escalar. Não liberar pendência crítica.
- [ ] **F7-04 · Orquestração** — Simular três dias, reiniciar trabalhadores, atrasar uma etapa e duplicar eventos. Preservar fila, orçamento, versões e prioridades.
- [ ] **F7-05 · Agente e pausa** — Solicitar ação fora do papel, pausar durante render e antes do envio, retomar seletivamente. Conferir ausência de novas chamadas, envios e avalanche de atrasados.
- [ ] **F7-06 · Aprendizado** — Coletar em 48 horas e 7 dias. Dados insuficientes não mudam estratégia. Uma hipótese nova por teste, histórico e reversão preservados.

Nota de implementação (28/12/2026): Fase 7 entregue localmente, migração escrita e não aplicada, testes focados do núcleo aprovados (23); critérios acima seguem abertos, sem aceite integrado nem homologação externa. Ver [FASE-7-KIRI](FASE-7-KIRI.md).

## 8 · Comunidade, vendas e agência

- [ ] **F8-01 · Inbox** — Duplicar comentário e simular reclamação. Uma conversa por origem, roteamento humano e resposta automática apenas quando permitida.
- [ ] **F8-02 · CRM** — Criar lead por palavra-chave autorizada, atualizar estágio e revogar consentimento. Bloquear novos envios e validar segregação por cliente.
- [ ] **F8-03 · Link na bio** — Visitar em celular, negar rastreamento opcional, abrir produto e atribuir apenas dados permitidos. Conferir domínio e links.
- [ ] **F8-04 · Conectores comerciais** — Para cada conector aceito testar venda, repetição, reembolso e ausência de vínculo. Verificar valor líquido e fila de reconciliação.
- [ ] **F8-05 · Analytics** — Confrontar métricas com amostra conhecida. Identificar indisponíveis, confirmadas e estimadas. Não somar audiência como pessoas únicas sem prova.
- [ ] **F8-06 · Agência** — Alternar cliente, revisar cena, aprovar lote e exportar PDF. Verificar permissões, identidade do cliente, link com expiração e ausência de outras marcas.

Nota de implementação (28/12/2026): Fase 8 entregue localmente, migração escrita e não aplicada, testes focados do núcleo aprovados (14), vendas só por importação manual; critérios acima seguem abertos, sem aceite integrado nem conector real. Ver [FASE-8-KIRI](FASE-8-KIRI.md).

## 9 · Operação e lançamento

- [~] **F9-01 · Superadmin** — Conceder e expirar plano, conferir totais e impersonação com motivo, início e fim auditados. Operador comum sem acesso. [Kiri 29/12](evidencias/validacao-pull-kiri.json)
- [ ] **F9-02 · Antiabuso** — Simular picos legítimos de agência e repetição abusiva. Aplicar contenção por organização e canal, aviso e revisão auditável.
- [ ] **F9-03 · Privacidade** — Verificar identidade e escopo, exportar, solicitar exclusão e conferir banco, mídia, filas e retenções justificadas. Testar reaplicação após restauração.
- [ ] **F9-04 · VPS** — Instalar revisão em VPS limpa autorizada pelo README. Verificar Caddy, certificados, serviços internos, migrações, tarefas e reinício.
- [ ] **F9-05 · Recuperação** — Restaurar banco, mídias e configurações em ambiente isolado. Comparar amostras, acesso a chaves, filas e medir tempo e perda de dados.
- [ ] **F9-06 · Observabilidade** — Simular job falho, fila atrasada, disco e memória sob pressão. Conferir alerta, resolução, identificador de correlação e ausência de segredos.
- [ ] **F9-07 · Entrega pública** — Instalação reproduzível, revisão publicada rastreável, matriz crítica aprovada, revisão de idioma e acessibilidade, rollback ensaiado e pendências declaradas.

Nota de implementação (28/12/2026): Fase 9 entregue localmente na VM (admin/anti-abuso, privacidade, observabilidade, exemplos de deploy/backup e rascunhos legais), migrações escritas e não aplicadas, nada deployado; critérios acima seguem abertos. Ver [FASE-9-KIRI](FASE-9-KIRI.md) e [LANCAMENTO](LANCAMENTO.md).
