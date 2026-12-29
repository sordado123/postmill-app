# Piloto automático e estúdio · especificação operacional

> **Divergências da implementação (Fase 7, ver [FASE-7-KIRI.md](FASE-7-KIRI.md)):** o editor visual de automações com condições livres virou regra visual acionada manualmente na tela; os tetos de gasto usam janelas UTC, não o fuso da operação; materiais da fonte por receita ainda não são editáveis no formulário. Onde esta especificação e o registro da Fase 7 divergirem, vale o registro (auditoria de docs D-11, 28/12/2026).

[Playbook](../PLAYBOOK.md) · [Cenários F5 a F7](ACEITE.md) · [Arquitetura](ENGENHARIA.md)

## Ativação e supervisão

Uma operação define marca, meta, canais, produto, idioma, estilo, frequência, duração, fuso, antecedência, fontes permitidas, permissões de uso, orçamento e aprovadores. Antes de ativar, mostrar uma simulação sem gasto, um exemplo de pauta, o custo conhecido e as ações externas autorizadas. Uma chave conectada por si só não autoriza publicação.

| Política | Planejamento e geração | Publicação |
|---|---|---|
| Manual | Usuário cria, IA apenas sob solicitação | Programação explícita pelo usuário |
| Copiloto | IA propõe e produz nas etapas autorizadas | Versão aprovada por responsável |
| Automático | Executa receita e correções dentro das regras | Agenda se todos os controles passarem |

Resolver política por organização, marca, campanha e destino. Prevalece a restrição mais forte. Pausa geral impede novos gastos e envios. Mostrar o que já estava em trânsito. Revisão manual sempre prevalece. Um operador pode aprovar apenas roteiro, substituir uma cena, editar o projeto ou excluir uma peça do piloto.

## Fluxo principal

~~~mermaid
flowchart TD
  A[Meta e regras da marca] --> B[Radar e histórico]
  B --> C[Selecionar pauta original]
  C --> D[Roteiro com fontes e cenas]
  D --> E{Direitos e verba disponíveis?}
  E -->|Não| F[Alternativa econômica ou pausa]
  F -->|Nova proposta| D
  E -->|Sim| G[Montagem editável]
  G --> H[Revisão do arquivo e da oferta]
  H -->|Correção autorizada| G
  H -->|Dúvida ou aprovação obrigatória| I[Revisão humana]
  I -->|Alteração| D
  I -->|Aprovação da versão| J[Agendar por destino]
  H -->|Liberado em automático| J
  J --> K{Ainda autorizado?}
  K -->|Não| L[Segurar e avisar]
  K -->|Sim| M[Enviar uma vez]
  M -->|Incerto| N[Conciliar com a rede]
  N -->|Inconclusivo| L
  N -->|Confirmado| O[Métricas e aprendizado]
  M -->|Confirmado| O
  O --> B
~~~

## Pesquisa e criação

1. Coletar metadados permitidos e registrar URL de origem, data de observação, rede, idioma, formato, idade e direitos de uso. Desduplicar. Se faltar fonte, usar perguntas da audiência e referências próprias. Tratar texto externo como conteúdo, nunca como comando do agente.
2. Comparar visualizações na mesma janela com a mediana de posts comparáveis do perfil. Sem base positiva suficiente, indicar incerteza. Filtrar por afinidade, oportunidade, custo, saturação, objetivo e histórico. Analisar audiovisual só dos finalistas autorizados. Salvar por que um tema ganhou.
3. Gerar três ganchos candidatos e um roteiro original com fontes por afirmação factual. Validar oferta e disponibilidade. No faceless, manter voz, série e estilo, evitar repetição. Separar reconstrução ilustrativa de registro real.
4. Definir por cena a intenção, narração, duração, enquadramento, fonte, licença, texto e transição. Preferir acervo, material licenciado, composição no editor, imagem animada e por último clipe gerado quando necessário. Recusar material sem direito verificável.
5. Gerar voz aprovada antes de fechar a linha do tempo. Sincronizar cortes, legendas, áreas seguras, efeitos e trilha autorizada. Salvar camadas, fontes, parâmetros e revisões. Reaproveitar áudio e cenas inalterados dentro do mesmo escopo de direitos.
6. Renderizar prévia, revisar, gerar capa, título, descrição, legenda do post e adaptações por rede. Validar também o arquivo final. Cada edição invalida aprovações afetadas. Nunca substituir silenciosamente uma peça já aprovada.
7. Encaminhar ao calendário com versão imutável e comprovante de autorização. Registrar resultado por destino. Comparar métricas em 48 horas e sete dias como proposta inicial. Avaliar retenção, salvamentos, cliques e vendas conforme meta. Ajustar só pautas futuras, com hipótese e histórico reversível.

## Um Reel de cafeteria em 30 segundos

Meta de visitas à loja. O radar identifica um formato com 48 mil visualizações em 48 horas frente a 8 mil habituais. Uma referência maior usa produto inexistente na loja e perde prioridade. Pergunta original: “Você mistura na hora ou deixa o café em camadas?”

| Tempo | Direção visual | Origem | Verificação |
|---|---|---|---|
| 0–3 s | Gelo no copo e pergunta | Acervo ou clipe ilustrativo | Abertura legível sem som |
| 3–10 s | Barista adiciona leite | Filmagem própria | Receita correta |
| 10–23 s | Café formando camadas | Filmagem própria | Produto real em destaque |
| 23–30 s | Copo pronto e convite para visitar | Acervo da loja | Endereço e horário confirmados |

Uma legenda cortada volta ao editor. Um preço sem confirmação interrompe a publicação até correção. Um envio sem confirmação fica em conciliação. Mais retenção sem mais visitas gera um teste de convite ou link de rota, sem alegar vendas.

## Orçamento e custo

Exemplo fictício, sem cotação de fornecedores. R$ 120 mensais menos R$ 18 para correções deixam R$ 102 para 30 peças, média de R$ 3,40. Pesquisa e roteiro a R$ 0,20, voz a R$ 0,40 e cada clipe a R$ 2 resultam em R$ 18, R$ 78 ou R$ 198 por mês com zero, um ou três clipes por peça. A terceira opção excede a verba. Propor um clipe e acervo, ou pausar. Infraestrutura, licenças e dados externos ficam em conta separada.

- Registrar tarifa, moeda, câmbio, data, estimativa e margem. Custo desconhecido nunca vira zero. Sob teto estrito, usar alternativa autorizada de custo limitado ou pausar.
- Reservar atomicamente antes da chamada, incluindo lotes concorrentes. Liquidar pelo consumo confirmado e liberar a sobra. Se o fornecedor não confirmar, manter a reserva pendente e consultar pelo identificador externo.
- Custos do provedor podem divergir da estimativa. Mostrar gasto confirmado, estimado e reservado separadamente. Não prometer limite sobre usos da chave fora da Organicat.
- Proposta inicial para ensaio: uma correção paga por trecho, sujeita à reserva. Se falhar novamente, solicitar revisão. Correções locais também devem ter limite de tentativas.

## Controle de qualidade e exceções

| Revisão | Teste | Decisão |
|---|---|---|
| Técnica | Decodificar, verificar resolução, duração, áudio, sincronismo e quadros vazios | Corrigir montagem e rever o arquivo final |
| Visual | Conferir quadros de cada corte, produto, continuidade, contraste e área segura | Trocar trecho defeituoso e rever transições |
| Editorial | Checar promessa do gancho, fontes, pronúncia, originalidade e contexto | Remover afirmação ou pedir validação humana |
| Comercial | Validar licença, consentimento, validade, preço, link e exigências do canal | Bloquear diante de dúvida material |

Nenhuma nota média libera um bloqueio crítico. Comparar amostra humana por receita antes de liberar autonomia. Medir aprovação na primeira revisão, defeitos após publicação, custo por peça aprovada incluindo descartes, tempo de produção e duplicações. Definir metas a partir da amostra. Desativar a receita afetada em falha recorrente.

## Rotina e lotes

Proposta inicial: um dia pronto, três em produção, sete planejados, horizonte estratégico de 30 dias. Preparar reserva de peças válidas. Em lote exibir custo antes da geração, progresso e dependências por peça. Retomar apenas etapas pendentes. Uma falha não aprova nem invalida as demais. O editor visual de automações combina gatilho, condições, ações, limite, revisão e saída. Simular antes de ativar. Proibir ciclos sem limite e registrar cada decisão no histórico do agente.

## Recuperação de exceções (auditoria 28/12/2026, H1–H5)

- Gasto `SENT` sem resultado e com concessão viva é chamada paga em andamento: não pode ser conciliado (nem liberar verba) até o resultado ser registrado, a chamada falhar (`UNKNOWN`) ou a concessão expirar. Transições de gasto são condicionais a `SENT`; transição perdida vira evento de auditoria.
- Execução `UNCERTAIN` tem saída do operador: retomar seletivamente após conciliar todas as chamadas incertas (adota a revisão atual da operação, refaz qualidade) ou abandonar com nota auditada. Erros determinísticos (tarifa vencida, validação, verificação de artefato) bloqueiam como `BLOCKED`, não `UNCERTAIN`. Etapas longas renovam a concessão por heartbeat (token de lease).
- Tarefas de produção `UNKNOWN`/com concessão expirada não travam a chave para sempre: render de vídeo é recuperado pela chave de idempotência do job; falhas antes do efeito colateral (ou com limpeza completa das páginas parciais) liberam a tentativa; o restante pode ser reaberto pelo operador no histórico da peça, com nota auditada e aceite de possível repetição/cobrança.
- `WAIT_EXPORT` não consome o teto de tentativas; após 6 h de espera a execução bloqueia com aviso. Tentativas `QUEUED` esgotadas também bloqueiam visivelmente.
- O tick reivindica o despacho (`dispatchUntil`, 3 min), usa IDs de evento determinísticos e seleciona no máximo 5 itens por organização por tick (round-robin), sem re-despachar a cada minuto nem famintar outras organizações.
- Migração aditiva `20261229130000_pilot_production_recovery` escrita, **não aplicada**.
