# Canais · preparação e homologação

28/12/2026 · F4-01/F4-02 · revisão do código local e documentos oficiais. Nenhuma conta externa ou publicação real validada.

## Modelo SaaS: OAuth em um clique (apps da plataforma)

> **Fluxo Meta (29/12/2026):** ver `docs/FLUXO-LOGIN-META.md` — manter
> dois apps; trocar a config do Facebook para system user (nunca expira);
> `client_business_id` persistido no canal; erros Graph em pt-BR com CTA
> de reconexão; Advanced Access (incl. `public_profile`) antes do público.

Cliente NÃO cadastra App ID/Secret. O operador configura os apps da
plataforma no `.env` do deploy e o fluxo vira: Add channel → consentimento
OAuth da rede → seleção de Página/conta. O formulário de chaves por
organização continua existindo só como opção avançada (agência com app
próprio; config da org tem precedência sobre o env). Resolução:
`channel-env-credentials.ts` (env, ao vivo, nunca persistido no tenant) →
`IntegrationManager.getClientInformation`; a UI recebe
`platformConfigured` e esconde o formulário atrás de "Advanced".

Env obrigatória na VM (segredos só no `.env`, nunca no chat/repo):

```
FACEBOOK_APP_ID=1166084809642719        # app Organicat
FACEBOOK_APP_SECRET=<secret do app Organicat>
FACEBOOK_CONFIG_ID=1160532546993267     # config "Organicat Facebook"
INSTAGRAM_APP_ID=30366575046262319      # app Organicat Social
INSTAGRAM_APP_SECRET=<secret do Organicat Social>
INSTAGRAM_CONFIG_ID=1873539730458417    # login unificado
```

Sem o par completo (id sem secret), o one-click desliga silenciosamente e
o cliente cai no formulário de chaves — o backend agora loga
`Platform app for channel ... is incomplete` no boot. Limite: em modo
desenvolvimento da Meta só contas com papel no app conectam; cliente
público exige App Review aprovado (Advanced Access) nos dois apps.

### Apps da plataforma no banco (sem .env) — caminho principal

Desde 2026-12-29 os apps da plataforma também vivem no banco
(`PlatformProviderConfiguration`, 1 linha por canal, credenciais AES-GCM
via `EncryptionService`), gerenciados pelo dono da instância (super admin)
em **Settings → Channels → "Platform apps (one-click connect)"**:

1. Salve o app na sua org (Add channel, como já feito p/ facebook e
   instagram-standalone).
2. Clique **"Promover da minha org"** — o backend copia os valores
   criptografados da config da org pra linha da plataforma, no servidor.
   Secret nunca sai do servidor nem volta pro frontend (respostas só têm
   flags de presença).
3. Pronto: qualquer org conecta em um clique. Botão Enable/Disable liga e
   desliga o app da plataforma; `PUT /admin/platform-apps/:identifier`
   permite cadastro manual (write-only).

Ordem de resolução (connect sem config vinculada):
**configuração primária habilitada da organização → app ativo da plataforma no banco → app do ambiente**.
Canal explicitamente vinculado a uma configuração da organização mantém
aquela config. Endpoints: `GET/POST promote/PUT/PATCH
/admin/platform-apps` (super admin). A migration
`20261230120000_platform_provider_configuration` cria apenas a tabela e o índice.
O operador deve verificar a identidade do proprietário e registrar a concessão
administrativa separadamente. A ordem de cadastro não concede privilégios.
Para atualizar, reconstruir a imagem e executar `prisma migrate deploy`,
buildar fora da e2-medium (build lá levou ~70 min) e só rodar a imagem nela.

## Cadastro por rede

Use a origem HTTPS real da instalação como FRONTEND_URL. Copie o callback exibido pelo catálogo, sem trocar localhost por um domínio que não aponta para esta instalação. Registre política de privacidade e termos do operador. As chaves ficam na configuração cifrada da organização; reconectar preserva a configuração e versão do canal. O retorno precisa manter o state e a organização que iniciaram a conexão.

| Rede e adaptador | Aplicativo e permissões de publicação | Callback esperado |
|---|---|---|
| Instagram direto, instagram-standalone | Aplicativo Meta com Instagram Login, conta profissional e permissões instagram_business_basic e instagram_business_content_publish. O adaptador também solicita comentários e métricas. | /integrations/social/instagram-standalone |
| Instagram por Facebook, instagram | Aplicativo Meta, Facebook Login e seleção da página/conta vinculada. Conferir instagram_basic, instagram_content_publish e permissões das páginas no catálogo. | /integrations/social/instagram |
| TikTok, tiktok | Login Kit e Content Posting API; video.publish para publicação direta, video.upload para envio de rascunho, além dos escopos de identidade e leitura usados pelo adaptador. | /integrations/social/tiktok |
| YouTube, youtube | Projeto Google Cloud com YouTube Data API e consentimento OAuth; youtube.upload para upload, além dos escopos efetivamente solicitados pelo adaptador. | /integrations/social/youtube |
| LinkedIn pessoal, linkedin | Produtos de login e Share on LinkedIn; w_member_social para publicação do membro. | /integrations/social/linkedin |
| LinkedIn organização, linkedin-page | Acesso ao Community Management e autorização adequada na página; w_organization_social para publicação. | /integrations/social/linkedin-page |

A lista efetivamente pedida está no catálogo e nos adaptadores versionados. Escopos extras para comentários, estatísticas e seleção de páginas não devem ser removidos sem ajustar as funcionalidades correspondentes.

Instagram precisa de mídia acessível ao provedor e das permissões aplicáveis ao tipo de conta. [Publicação Instagram](https://developers.facebook.com/documentation/instagram-platform/content-publishing).

TikTok exige autorização do usuário e auditoria para remover a restrição de visualização privada dos aplicativos não auditados. Verificação de domínio e limites também dependem da modalidade. [Content Posting](https://developers.tiktok.com/docs/en/content-posting-api-overview), [Login Kit Web](https://developers.tiktok.com/docs/en/login-kit-web).

YouTube exige o consentimento OAuth e escopo de upload; projetos sem a verificação aplicável podem ter restrições de visibilidade. [Upload de vídeos](https://developers.google.com/youtube/data/reference/rest/v3/videos/insert).

LinkedIn separa a publicação de membros das permissões e produtos das organizações. [Share on LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin), [Community Management](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-api-migration-guide).

## Roteiro único de homologação

- [ ] Registrar aplicativo, callbacks, domínio e documentos do operador.
- [ ] Autorizar a conta de teste e confirmar organização e destino selecionados.
- [ ] Recusar consentimento e conferir recuperação sem persistir código ou segredo.
- [ ] Reconectar sem duplicar o canal nem trocar sua configuração.
- [ ] Revogar acesso e conferir aviso e recuperação.
- [ ] Agendar uma peça autorizada, conferir conteúdo, fuso, horário, identificador e link no destino.
- [ ] Conferir rejeição, resposta incerta e resultado parcial sem reenvio cego.
- [ ] Remover o conteúdo de teste quando autorizado e registrar o resultado.

Repetir a lista em cada adaptador usado. Revisão estática e compilação não equivalem a autorização OAuth ou publicação real. Não há túnel HTTPS, aplicativo ou conta externa novo criado por esta etapa.

## Status em 29/12/2026

Domínio temporário escolhido pelo João: `organicat.memly.site` (páginas
legais no ar: /termos, /privacidade, /exclusao-de-dados, /dpa; operador
Axon Fusion Performance, Belo Horizonte/MG). `organicat.com.br` estava
disponível no Registro.br nessa data; registrar antes de submeter
reviews para não refazer redirect URIs/vídeos. Caixas
suporte@/privacidade@organicat.memly.site nomeadas nos textos, ainda não
criadas.

Apps Meta criados (portfólio Adgenius, já verificado; ícone 1024
enviado nos dois; nenhum review submetido; nenhum segredo neste repo):

- **Organicat** (ID 1166084809642719) — casos de uso Instagram + Página;
  redirects `/integrations/social/facebook` e
  `/integrations/social/instagram` salvos. Chamadas de teste reais em
  29/12/2026 via Graph API Explorer: sucesso em public_profile,
  pages_show_list, business_management, pages_read_engagement,
  pages_read_user_content, instagram_basic, pages_manage_posts e
  pages_manage_engagement (post não publicado criado/comentado/apagado).
  `instagram_content_publish` bloqueado por restrição da conta IG de
  teste e `instagram_manage_messages` por DM desativado — repetir com
  conta liberada. Pacote de submissão (subconjunto de 7 permissões
  primeiro) em `~/workspace/organicat/meta-review/SUBMISSAO-APP1.md`.
- **Organicat Social** (ID 30366575046262319) — Instagram direto;
  redirect `/integrations/social/instagram-standalone` salvo;
  permissões `instagram_business_*` adicionadas. Apps novos não têm mais
  "API setup with Instagram Login"; a Meta exige login unificado.
  **Configuração unificada criada em 29/12/2026** (config_id
  1873539730458417, token de system user, só Contas do Instagram,
  permissões instagram_basic/content_publish/manage_comments/
  manage_messages — ads removidos na edição). **Adaptador implementado**
  (modo duplo: com Configuration ID usa login unificado em
  graph.facebook.com e descoberta via /me/assigned_instagram_accounts
  com seleção de conta; sem, mantém Instagram Login legado). Env da
  plataforma: INSTAGRAM_APP_ID/SECRET = Meta App ID/Secret do Organicat
  Social + INSTAGRAM_CONFIG_ID=1873539730458417. Para analytics,
  instagram_manage_insights não está na configuração atual. Detalhes em
  `~/workspace/organicat/meta-review/LOGIN-UNIFICADO.md`.
  **Bug real 29/12/2026:** token de system user começa com `EAG`, não
  `EAA`; a detecção por prefixo mandava `pages()` pro fluxo legado
  (graph.instagram.com → code 190 → lista vazia "couldn't find any
  business"). Corrigido: token unificado = prefixo `EA`, com fallback de
  descoberta via `/me/accounts` (cross-portfólio). Token salvo na VM
  respondia 200 em assigned_instagram_accounts (1 conta) o tempo todo —
  não era portfólio nem compartilhamento.

Próximos apps preparados (escopos conferidos no código, nada criado):
Threads, TikTok, YouTube/Google e LinkedIn pessoal + página em
`~/workspace/organicat/meta-review/oauth/PROXIMOS-APPS.md`.
