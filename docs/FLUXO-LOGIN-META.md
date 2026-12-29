# Fluxo de login Meta — Organicat (Facebook + Instagram)

Pesquisa na documentação da Meta, 29/12/2026. Vale para os canais
`facebook`, `instagram` (via Página) e `instagram-standalone` (direto).

## Recomendação: dois apps (manter o atual)

**Manter dois apps Meta** — "Organicat" (Facebook/Página + Instagram via
Página) e "Organicat Social" (Instagram direto, login unificado):

- O login unificado do Instagram é uma configuração própria de Facebook
  Login for Business; misturar com as configurações de Página no mesmo app
  aumenta o escopo de cada App Review e a chance de rejeição em bloco.
- Permissões numa configuração são **tudo-ou-nada**: o cliente concede o
  pacote inteiro ou nada. Configurações mínimas por fluxo convertem melhor
  e passam no review com menos justificativa.
- Um app só faria sentido se a Meta unificasse os casos de uso; hoje os
  casos "Gerenciar tudo na sua Página" e "Gerenciar mensagens e conteúdo
  no Instagram" têm revisões e ativos diferentes.

## Princípios (documentação Meta)

1. **Facebook Login for Business é o fluxo preferido para Tech Providers**
   (SaaS). A *configuração* define tipo de token, ativos e permissões; o
   diálogo usa `config_id`, sem `scope=`.
2. **Token de Business Integration System User** (`EAG…`) é o certo para
   publicação automatizada: não expira, não depende de uma pessoa continuar
   na empresa do cliente. Token de usuário (`EAA…`) expira (~60 dias) e
   morre se a pessoa sair/revogar.
3. **Login unificado do Instagram**: um token por *cliente* (empresa),
   cobrindo as contas compartilhadas. Guardar o `client_business_id`
   (`GET /me?fields=client_business_id`) junto do token — é a chave da
   Token Management API para renovar/revogar. Contas via
   `/me/assigned_instagram_accounts`. Recursos novos do Instagram só
   chegam no login unificado.
4. **Advanced Access para tudo, inclusive `public_profile`**, antes de
   abrir para clientes públicos. Em modo desenvolvimento só contas com
   papel no app conectam.

## Configurações recomendadas (criar no painel Meta)

### App 1 — Organicat (Facebook)

Substituir a configuração atual de **token de usuário**
(`1160532546993267`) por uma de **system user**:

| Campo | Valor |
|---|---|
| Nome | Organicat Facebook (system user) |
| Tipo de token | Business Integration System User (nunca expira) |
| Ativos | Páginas do Facebook apenas |
| Permissões | `pages_show_list`, `pages_manage_posts`, `pages_manage_engagement`, `pages_read_engagement`, `pages_read_user_content`, `read_insights` |
| Fora da config | `business_management` (só se precisar listar empresas), permissões de Instagram/ads |

O adaptador já suporta: token `EAG…` pula o `fb_exchange_token`, expiração
reportada como longa e `client_business_id` persistido no canal. Depois de
criar, trocar `FACEBOOK_CONFIG_ID` no `.env` da plataforma e reconectar os
canais de teste.

> Instagram via Página continua no App 1 com as permissões
> `instagram_basic`/`instagram_content_publish` (+ comentários/insights
> quando aprovadas). Se o Instagram direto (App 2) cobrir o caso, avaliar
> aposentar o via-Página para reduzir review.

### App 2 — Organicat Social (Instagram direto)

Configuração atual `1873539730458417` já está no formato certo:

| Campo | Valor |
|---|---|
| Tipo de token | Business Integration System User (nunca expira) |
| Ativos | Contas do Instagram apenas |
| Permissões | `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, `instagram_manage_messages` |
| Fora da config | ads (`ads_management`/`ads_read` removidos), `instagram_manage_insights` (Meta não oferece nesta config; analytics de IG fica no App 1) |

## O que o código faz hoje

- Credencial da plataforma via `.env` (`FACEBOOK_*`/`INSTAGRAM_*` com
  `CONFIG_ID`): cliente só consente e escolhe a conta (one-click SaaS).
  App próprio por organização continua como opção avançada.
- `client_business_id` buscado no `authenticate()` (Facebook e Instagram
  unificado) e persistido em `Integration.clientBusinessId`
  (migration `20261230130000_integration_client_business_id`, coluna
  nullable). Reconexão/refresh sem o campo preserva o valor guardado.
- Tipo de token: sinal autoritativo é a configuração (`config_id`);
  prefixo (`EAG`/`EAA`/`IGAA`) é só fallback heurístico
  (`classifyMetaToken` no kernel) — a Meta não documenta prefixos como
  contrato.
- Erros Graph mapeados para pt-BR com ação clara: `190` token
  expirado/revogado → reconectar; `10`/`200` permissão → reconectar
  compartilhando ativo/permissões; `4/17/32/613` rate limit → retry;
  `368` bloqueio de política; `100` parâmetro/ativo não compartilhado.
- Reconexão preserva o canal (mesma linha, `internalId`, versão pinada e
  `clientBusinessId`).

## App Review — implicações

- Pedir Advanced Access **por permissão**, com descrição de uso,
  screencast e instruções de teste. Config mínima = menos permissões para
  justificar.
- `public_profile` também precisa de Advanced Access para cliente público.
- Não submeter no domínio temporário (`organicat.memly.site`) se o domínio
  final for outro: redirect URIs e URLs legais mudam e podem exigir nova
  revisão.
- Chamadas de teste precisam estar registradas (até 24h) antes de pedir
  Advanced Access de cada permissão.
