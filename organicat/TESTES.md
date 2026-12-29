# Estratégia de testes e qualidade

[Casos de aceite](ACEITE.md) · [Execuções](REGISTROS.md) · [Guia de testes original](../agents/testing.md) · [Procedimento write-tests](../agents/skills/write-tests/SKILL.md)

Os cenários são especificações. Escrever e executar testes automatizados faz parte das respectivas entregas. Registrar resultado de cada camada separadamente.

## Massa de teste reproduzível

- Organização A com marcas Café e História, organização B sem relação e identificadores distintos. Proprietário, editor, leitor, membro removido, cliente externo e operador da plataforma. Verificar política efetiva dos papéis originais.
- Relógio controlado, fuso America/Sao_Paulo e segunda marca em UTC. Usar início e fim de mês, fevereiro, troca de dia e instantes imediatamente antes, no limite e após cada vencimento.
- Criar organização em trial, ativa, em graça, expirada, cancelada, reativada e com cotas próximas do teto. Identificar um pedido pago, um atrasado e um evento repetido.
- Simulador social registra chamadas e efeitos remotos separadamente. Modos de sucesso, rejeição, token vencido, limitação, demora, aceite seguido de queda e resposta duplicada. Simulador de IA conta chamadas pagas e produz artefatos pequenos determinísticos.
- Acervo de teste com autorização, clipe vertical, voz, legenda longa, vídeo sem áudio, quadro vazio, licença vencida, oferta desatualizada e referência repetida. Usar dados fictícios. Não versionar sessões, credenciais, dados pessoais ou links assinados.

## Camadas e execução

Na raiz, com Node 24, pnpm 10.34.4 e dependências instaladas no ambiente de teste. Confirmar banco e serviços descartáveis no Kiri. Fluxo acordado em 28/12/2026: implementar o bloco completo antes da rodada consolidada. Durante a criação, limitar verificações aos riscos imediatos de dados, acesso e credenciais. Reexecutar apenas falhas ou alterações que justifiquem nova verificação. Regressão abrangente no fechamento integrado antes da entrega como produto pronto. Os comandos abaixo são referências, não uma sequência obrigatória a cada alteração.

~~~powershell
pnpm exec vitest run --root apps/backend
pnpm exec vitest run --root libraries/providers
pnpm exec vitest run --root apps/frontend
pnpm run test
pnpm run test:int
pnpm run test:coverage
pnpm run typecheck:providers
pnpm run typecheck:frontend-specs
pnpm exec eslint . --report-unused-disable-directives
pnpm run build
~~~

- Unidade com Vitest junto ao código. Cobrir limites, relógio, papéis, estados, renderização e mensagens. Confirmar descoberta das specs pela lista permitida do frontend e isolar cache SWR.
- Integração de banco em libraries/nestjs-libraries com arquivos *.int-spec.ts, configuração vitest-integration e TEST_DATABASE_ADMIN_URL de um PostgreSQL descartável. Um trabalhador. Testar transações, concorrência, migrações em base nova e retomada. Não apontar para produção.
- Provedores com respostas gravadas sanitizadas e sem rede, validar pedido e retorno. Rodar conformidade, metadados e estado OAuth. Identificar respostas ainda não confirmadas com credencial real.
- Playwright em e2e com instalação pnpm separada. A suíte não inicia a aplicação. Definir E2E_BASE explicitamente em loopback conforme frontend ativo. Inspecionar configurações, setup, origem do backend, redirecionamentos e credenciais de teste. Bloquear tráfego externo não autorizado. Executar primeiro um caso selecionado compatível com o ambiente. Nunca usar o destino público padrão.
- Sandbox Asaas e testes reais com provedores em execuções separadas, voluntárias, com contas de teste, limites e autorização. Registrar identificador sanitizado e custo. Simulação não encerra aceite real.
- Avaliação manual com teclado, leitor de tela quando disponível, celular e desktop. Verificar visual do arquivo exportado e publicado, além da prévia. Ler emails, textos de erro e documentos em pt-BR.

## Jornadas mínimas de regressão

| Jornada | Sequência | Prova necessária |
|---|---|---|
| Manual | Cadastro → pular IA → conectar canal simulado → criar → aprovação por link em plano elegível → agenda → envio | Um efeito remoto, nenhuma chamada paga e trilha da versão |
| Financeira | Trial → Pix sandbox → webhook duplicado → cota → atraso → suspensão → pagamento → cancelamento → retorno | Histórico, avisos únicos, bloqueio no servidor e preservação dos dados |
| Criação | Chave → copy → imagem → voz → clipe → legenda → ajuste local → render | Projeto editável, contagem de chamadas, custo, áudio e vídeo verificados |
| Autônoma | Tendência → receita → orçamento concorrente → revisão → pausa → retomada → perda de resposta | Sem novo gasto indevido, sem duplicação, destino incerto em revisão |
| Agência | Convidar → separar clientes → aprovar lote → revogar link → exportar PDF | Sem vazamento de outra marca. Versão alterada exige nova aprovação |
| Comercial | Conteúdo → link → lead → venda em duas fontes → estorno | Uma venda, origem explicável, saldo conciliado e consentimento respeitado |
| Recuperação | Backup → restaurar isolado → conferir arquivos, usuários e filas → ensaiar retorno | Integridade amostral e nenhum envio real durante restauração |

## Quando bloquear uma entrega

Isolamento incorreto, segredo exposto, perda de dados, cobrança duplicada, publicação indevida ou falha sem aviso impedem lançamento. Registrar defeito, conter impacto, reproduzir, corrigir, adicionar teste de regressão e repetir a jornada. Informar testes pulados, instáveis ou externos indisponíveis. Repetição bem-sucedida não apaga a falha original.
