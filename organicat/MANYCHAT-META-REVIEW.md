# Automações estilo ManyChat — permissões, webhook e revisão da Meta

Documento operacional das automações de Instagram/Facebook do Organicat
(palavra-chave em comentário/DM → conversa automática → lead no CRM).
**Não submeter revisão da Meta sem decisão do João.** Este arquivo é o
roteiro para quando ele decidir.

## O que foi implementado

- Fluxos (`AutomationFlow`) com gatilhos `COMMENT_KEYWORD`, `DM_KEYWORD` e
  `WELCOME` (primeira DM), nós de mensagem, botões (quick replies),
  condição, captura de dado/consentimento, passagem para pessoa e resposta
  de IA com a chave da organização (BYOK; sem provedor, usa texto modelo).
- Webhook público `GET/POST /webhooks/meta/automations`:
  - GET responde ao `hub.challenge` somente com `hub.verify_token` igual a
    `META_WEBHOOK_VERIFY_TOKEN`.
  - POST exige assinatura `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru
    com `META_APP_SECRET` ou `FACEBOOK_APP_SECRET`); sem segredo configurado,
    tudo é recusado (fail-closed).
- Envio pela Graph API com o token do canal conectado (`Integration.token`
  descriptografado; no Instagram o token guardado é `pageToken___userToken`
  e usamos a parte da Página):
  - Private reply Instagram: `POST /{comment-id}/private_replies`.
  - Private reply Facebook: `POST /me/messages` com
    `recipient: { comment_id }`.
  - DM: `POST /me/messages`, `messaging_type: RESPONSE`, quick replies para
    os botões.
- Janela de 24h: DM só é enviada se a última mensagem recebida da pessoa
  (`DmMessage` direção IN) tiver menos de 24h. Fora da janela, a execução
  pausa em `WAITING_WINDOW` e retoma quando a pessoa escrever — nunca
  enviamos fora da janela nem usamos tags promocionais.
- Lead no CRM (`CrmContact` da marca do fluxo) com consentimento LGPD: só
  vira `GRANTED` após "sim"/"aceito" explícito na conversa; "não" vira
  `DENIED`; silêncio continua `UNKNOWN`. E-mail capturado continua sujeito
  ao duplo opt-in existente antes de qualquer campanha.
- Simulação (dry-run) no painel: executa o fluxo sem chamar a Graph e sem
  gravar run/DM/lead.

## Variáveis de ambiente (servidor)

| Variável | Para quê |
|---|---|
| `META_WEBHOOK_VERIFY_TOKEN` | Token que você inventa e cola na configuração do webhook no app da Meta. |
| `META_APP_SECRET` (ou `FACEBOOK_APP_SECRET`) | App Secret do app da Meta, para validar a assinatura dos eventos. |
| `META_GRAPH_VERSION` | Opcional; padrão `v21.0`. |

Sem as duas primeiras, o painel avisa que o webhook não está configurado e
nenhum evento é aceito.

## Configuração no app da Meta (quando for ligar)

1. App do tipo **Business** no Meta for Developers, com os produtos
   **Messenger** e **Instagram** (Instagram API with Facebook Login, pois o
   canal conectado é Página + conta profissional vinculada).
2. **Webhooks** → objeto **Instagram**: URL de callback
   `https://<domínio>/api/webhooks/meta/automations` (conferir o prefixo real
   da API no deploy), verify token = `META_WEBHOOK_VERIFY_TOKEN`. Assinar os
   campos: `comments`, `live_comments`, `messages`, `messaging_postbacks`.
3. **Webhooks** → objeto **Page**: mesma URL/token. Assinar: `feed`
   (comentários), `messages`, `messaging_postbacks`.
4. Assinar cada Página/conta ao app (`/{page-id}/subscribed_apps` com os
   campos acima) — sem isso o webhook não recebe eventos daquela conta,
   mesmo com as permissões aprovadas. *(Passo ainda não automatizado no
   Organicat; fazer manualmente ou via Graph API Explorer na homologação.)*
5. Testar com o botão "Test" do painel de webhooks e com uma conta de teste
   comentando a palavra-chave num post real.

## Permissões para pedir na revisão (App Review)

Pedir somente o que a funcionalidade usa, com screencast de cada uma:

| Permissão | Uso no Organicat |
|---|---|
| `instagram_basic` | Identificar a conta profissional conectada. |
| `instagram_manage_comments` | Receber comentários e enviar private reply. |
| `instagram_manage_messages` | Receber e responder DMs do Instagram. |
| `pages_messaging` | Receber e responder mensagens da Página (Messenger). |
| `pages_manage_metadata` | Assinar a Página aos webhooks. |
| `pages_read_engagement` | Ler comentários da Página para casar palavra-chave. |
| `business_management` | Somente se o fluxo de conexão exigir ativos do Business Manager. |

Para cada permissão, o revisor precisa ver: login/conexão do canal, criação
da automação, comentário com a palavra-chave, DM automática chegando e o
lead aparecendo no CRM. Gravar em pt-BR com legendas em inglês simples
ajuda. Usar conta de teste com papel no app enquanto a revisão não sai —
contas com papel (admin/desenvolvedor/testador) funcionam sem revisão.

## Regras da Meta que o produto respeita (e o que não fazemos)

- **Janela de 24h**: respostas fora dela são bloqueadas no código
  (`WAITING_WINDOW`). Não usamos `messaging_type: UPDATE`/tags para
  promoção.
- **Private reply**: uma por comentário, dentro de 7 dias do comentário
  (limite da Meta; comentário antigo retorna erro da Graph e a execução é
  marcada `FAILED` com o erro registrado). A primeira mensagem do fluxo de
  comentário vai como private reply; as seguintes só vão depois que a
  pessoa responder na DM (abrindo a janela de 24h) — igual ao ManyChat.
- **Opt-in**: a automação só conversa com quem comentou/escreveu primeiro.
  Nada de DM fria, lista comprada ou disparo em massa.
- **Consentimento LGPD**: registrado com origem (`dm_explicit_sim_aceito`),
  data e fluxo; recusa explícita é respeitada (`DENIED`) e o fluxo pode
  desviar para uma despedida sem insistir.
- **Handoff humano**: nó dedicado encerra a automação e marca a execução
  como `HANDOFF` para a equipe assumir na caixa de entrada.

## Limitações honestas / próximos passos

- Assinatura das Páginas ao webhook (`subscribed_apps`) ainda é manual.
- Botões são quick replies (some após o toque); não há template de botões
  persistente nem carrossel de produtos ainda.
- Estatísticas por fluxo são contadores incrementais (execuções, concluídas,
  leads, consentimentos, handoffs, erros, esperas de janela); não há funil
  por nó ainda.
- `productId`/`trackedLinkId` são resolvidos se os modelos existirem no
  client; o caminho garantido hoje é `{{link}}`/`{{produto}}` com as URLs
  configuradas no próprio fluxo.
- Sem fila assíncrona: o webhook processa de forma síncrona e limitada por
  entrega (eventos isolados em try/catch, dedupe por `mid`/comentário). Se o
  volume crescer, mover para Inngest mantendo a mesma engine.
