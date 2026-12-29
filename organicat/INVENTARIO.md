# Cobertura da auditoria original

> A lista UI001–UI129 é o levantamento original da Fase 0. Rotas e jobs criados nas Fases 2–9 estão na seção "Pós-Fase 0" no fim deste arquivo, com IDs novos e sem renumerar os originais (auditoria de docs D-11, 28/12/2026). Contagem atual conferida em 28/12/2026: 141 `page.tsx`, 31 arquivos de função Inngest (sem specs).

[Procedimento](AUDITORIA.md) · [Registro](REGISTROS.md)

Levantamento por git ls-files na revisão de [projectstate](../projectstate.md). Marcar após inspeção documentada, inclusive se o resultado for defeito. Bloqueio de acesso continua aberto. Acrescentar modais, telas condicionais, emails e tarefas descobertas fora desta lista. Manter IDs ao atualizar o fork.

## 129 arquivos page.tsx

Base `apps/frontend/src/app/`. Grupos entre parênteses não são segmentos da URL. Usar dados sintéticos para parâmetros dinâmicos. Para cada item anotar URL efetiva sem tokens, perfil, desktop, celular, ação principal, idioma, erro e evidência.

- [x] UI001 · `(app)/(site)/agents/[id]/page.tsx` · 200/255 | 200/180 · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI002 · `(app)/(site)/agents/page.tsx` · 200/255 redir. | 200/180 redir.
- [x] UI003 · `(app)/(site)/analytics/page.tsx` · 200/778 | 200/681
- [x] UI004 · `(app)/(site)/analytics/v2/page.tsx` · 200/116 | 200/681 redir.
- [x] UI005 · `(app)/(site)/billing/lifetime/page.tsx` · 200/112 console | 200/55 console
- [x] UI006 · `(app)/(site)/billing/page.tsx` · 200/2568 | 200/2514
- [x] UI007 · `(app)/(site)/brands/[id]/kit/page.tsx` · 200/2816 | 200/2726
- [x] UI008 · `(app)/(site)/brands/[id]/knowledge/page.tsx` · 200/1047 | 200/993
- [x] UI009 · `(app)/(site)/brands/[id]/page.tsx` · 200/1564 redir. | 200/1510 redir.
- [x] UI010 · `(app)/(site)/brands/[id]/voice/page.tsx` · 200/1564 | 200/1510
- [x] UI011 · `(app)/(site)/brands/knowledge/page.tsx` · 200/620 | 200/566
- [x] UI012 · `(app)/(site)/brands/page.tsx` · 200/562 | 200/508
- [x] UI013 · `(app)/(site)/campaigns/[id]/page.tsx` · 200/1366 | 200/71
- [x] UI014 · `(app)/(site)/campaigns/[id]/report/page.tsx` · 200/11938 HTTP 404 | 200/11884 HTTP 404
- [x] UI015 · `(app)/(site)/campaigns/page.tsx` · 200/1127 | 200/1073
- [x] UI016 · `(app)/(site)/comments/page.tsx` · 200/107 | 200/53
- [x] UI017 · `(app)/(site)/dashboard/page.tsx` · 200/3329 | 200/3275
- [x] UI018 · `(app)/(site)/err/page.tsx` · 200/217 | 200/163
- [x] UI019 · `(app)/(site)/files/[[...path]]/page.tsx` · 200/556 | 200/477
- [x] UI020 · `(app)/(site)/media/ai-designer/page.tsx` · 200/2042 | 200/1876
- [x] UI021 · `(app)/(site)/media/azure/page.tsx` · 200/267 | 200/812
- [x] UI022 · `(app)/(site)/media/bedrock/page.tsx` · 200/946 | 200/101
- [x] UI023 · `(app)/(site)/media/black-forest-labs/page.tsx` · 200/950 | 200/784
- [x] UI024 · `(app)/(site)/media/deepgram/page.tsx` · 200/960 | 200/794
- [x] UI025 · `(app)/(site)/media/deepinfra/page.tsx` · 200/943 | 200/777
- [x] UI026 · `(app)/(site)/media/designer/page.tsx` · 200/1443 | 200/822
- [x] UI027 · `(app)/(site)/media/designer/view/page.tsx` · 200/331 | 200/165
- [x] UI028 · `(app)/(site)/media/did/page.tsx` · 200/267 | 200/101
- [x] UI029 · `(app)/(site)/media/elevenlabs/page.tsx` · 200/931 | 200/765
- [x] UI030 · `(app)/(site)/media/fal/page.tsx` · 200/885 | 200/719
- [x] UI031 · `(app)/(site)/media/fireworks/page.tsx` · 200/267 | 200/96
- [x] UI032 · `(app)/(site)/media/gateway/page.tsx` · 200/267 | 200/98
- [x] UI033 · `(app)/(site)/media/genviral/page.tsx` · 200/267 | 200/101
- [x] UI034 · `(app)/(site)/media/google-ai/page.tsx` · 200/937 | 200/101
- [x] UI035 · `(app)/(site)/media/groq/page.tsx` · 200/267 | 200/762
- [x] UI036 · `(app)/(site)/media/hedra/page.tsx` · 200/979 | 200/813
- [x] UI037 · `(app)/(site)/media/heygen/page.tsx` · 200/887 | 200/721
- [x] UI038 · `(app)/(site)/media/higgsfield/page.tsx` · 200/267 | 200/101
- [x] UI039 · `(app)/(site)/media/ideogram/page.tsx` · 200/267 | 200/761
- [x] UI040 · `(app)/(site)/media/kling-ai/page.tsx` · 200/267 | 200/101
- [x] UI041 · `(app)/(site)/media/kling/page.tsx` · 200/267 | 200/101
- [x] UI042 · `(app)/(site)/media/leonardo/page.tsx` · 200/267 | 200/757
- [x] UI043 · `(app)/(site)/media/ltx/page.tsx` · 200/267 | 200/101
- [x] UI044 · `(app)/(site)/media/luma/page.tsx` · 200/267 | 200/101
- [x] UI045 · `(app)/(site)/media/minimax/page.tsx` · 200/954 | 200/788
- [x] UI046 · `(app)/(site)/media/openai/page.tsx` · 200/943 | 200/777
- [x] UI047 · `(app)/(site)/media/openrouter/page.tsx` · 200/267 | 200/101
- [x] UI048 · `(app)/(site)/media/page.tsx` · 200/1742 | 200/1576
- [x] UI049 · `(app)/(site)/media/pika/page.tsx` · 200/839 | 200/673
- [x] UI050 · `(app)/(site)/media/queue/page.tsx` · 200/646 | 200/480
- [x] UI051 · `(app)/(site)/media/qwen/page.tsx` · 200/922 | 200/756
- [x] UI052 · `(app)/(site)/media/recraft/page.tsx` · 200/267 | 200/101
- [x] UI053 · `(app)/(site)/media/reelfarm/page.tsx` · 200/267 | 200/101
- [x] UI054 · `(app)/(site)/media/replicate/page.tsx` · 200/267 | 200/101
- [x] UI055 · `(app)/(site)/media/runway/page.tsx` · 200/981 | 200/815
- [x] UI056 · `(app)/(site)/media/siliconflow/page.tsx` · 200/267 | 200/101
- [x] UI057 · `(app)/(site)/media/stability-ai/page.tsx` · 200/886 | 200/101
- [x] UI058 · `(app)/(site)/media/stock-audio/page.tsx` · 200/267 | 200/145
- [x] UI059 · `(app)/(site)/media/stock-icons/page.tsx` · 200/395 | 200/227
- [x] UI060 · `(app)/(site)/media/stock-photos/page.tsx` · 200/267 | 200/107
- [x] UI061 · `(app)/(site)/media/stock-stickers/page.tsx` · 200/309 | 200/145
- [x] UI062 · `(app)/(site)/media/stock-vectors/page.tsx` · 200/309 | 200/142
- [x] UI063 · `(app)/(site)/media/stock-videos/page.tsx` · 200/309 | 200/150
- [x] UI064 · `(app)/(site)/media/suno/page.tsx` · 200/1011 | 200/845
- [x] UI065 · `(app)/(site)/media/tavus/page.tsx` · 200/930 | 200/764
- [x] UI066 · `(app)/(site)/media/togetherai/page.tsx` · 200/267 | 200/101
- [x] UI067 · `(app)/(site)/media/vertex/page.tsx` · 200/267 | 200/778
- [x] UI068 · `(app)/(site)/media/wan/page.tsx` · 200/267 | 200/98
- [x] UI069 · `(app)/(site)/media/xai/page.tsx` · 200/267 | 200/817
- [x] UI070 · `(app)/(site)/notifications/page.tsx` · 200/1369 | 200/1315
- [x] UI071 · `(app)/(site)/page.tsx` · 200/2617 redir. | 200/3278 redir.
- [x] UI072 · `(app)/(site)/posts/page.tsx` · 200/6508 | 200/5368
- [x] UI073 · `(app)/(site)/posts/post/[id]/page.tsx` · 200/757 HTTP 404 | 200/642 HTTP 404
- [x] UI074 · `(app)/(site)/posts/post/page.tsx` · 200/451 HTTP 400 | 200/423 HTTP 400
- [x] UI075 · `(app)/(site)/profile/[id]/page.tsx` · 200/186 | 200/132
- [x] UI076 · `(app)/(site)/replies/page.tsx` · 200/9301 | 200/9247
- [x] UI077 · `(app)/(site)/settings/ai/brands/[id]/page.tsx` · 200/580 | 200/303
- [x] UI078 · `(app)/(site)/settings/ai/brands/page.tsx` · 200/580 | 200/306
- [x] UI079 · `(app)/(site)/settings/ai/llm-providers/page.tsx` · 200/980 | 200/2252
- [x] UI080 · `(app)/(site)/settings/ai/model-defaults/page.tsx` · 200/1340 | 200/1066
- [x] UI081 · `(app)/(site)/settings/ai/page.tsx` · 200/2526 redir. | 200/679
- [x] UI082 · `(app)/(site)/settings/ai/prompt-library/page.tsx` · 200/724 | 200/454
- [x] UI083 · `(app)/(site)/settings/ai/prompt-templates/page.tsx` · 200/740 | 200/466
- [x] UI084 · `(app)/(site)/settings/approved-apps/page.tsx` · 200/503 | 200/272
- [x] UI085 · `(app)/(site)/settings/autopost/page.tsx` · 200/700 | 200/465
- [x] UI086 · `(app)/(site)/settings/broadcast/page.tsx` · 200/547 | 200/304
- [x] UI087 · `(app)/(site)/settings/channels/page.tsx` · 200/494 | 200/319
- [x] UI088 · `(app)/(site)/settings/comms/page.tsx` · 200/567 | 200/325
- [x] UI089 · `(app)/(site)/settings/content/ai-media/page.tsx` · 200/1835 | 200/1555
- [x] UI090 · `(app)/(site)/settings/content/content-packs/page.tsx` · 200/1344 | 200/1064
- [x] UI091 · `(app)/(site)/settings/content/media-defaults/page.tsx` · 200/3203 HTTP 429 | 200/2923 HTTP 429
- [x] UI092 · `(app)/(site)/settings/content/page.tsx` · 200/600 | 200/317
- [x] UI093 · `(app)/(site)/settings/content/sets/page.tsx` · 200/967 | 200/692
- [x] UI094 · `(app)/(site)/settings/content/signatures/page.tsx` · 200/915 | 200/633
- [x] UI095 · `(app)/(site)/settings/developers/page.tsx` · 200/1238 | 200/999
- [x] UI096 · `(app)/(site)/settings/organization/page.tsx` · 200/611 | 200/368
- [x] UI097 · `(app)/(site)/settings/page.tsx` · 200/2402 | 200/2160
- [x] UI098 · `(app)/(site)/settings/shortlinks/page.tsx` · 200/1814 | 200/1569
- [x] UI099 · `(app)/(site)/settings/storage/audit/page.tsx` · 200/2540 | 200/2271
- [x] UI100 · `(app)/(site)/settings/storage/page.tsx` · 200/580 | 200/338
- [x] UI101 · `(app)/(site)/settings/storage/providers/page.tsx` · 200/1458 | 200/1216
- [x] UI102 · `(app)/(site)/settings/storage/usage/page.tsx` · 200/694 | 200/447
- [x] UI103 · `(app)/(site)/settings/subscription/page.tsx` · 200/421 | 200/179
- [x] UI104 · `(app)/(site)/settings/team/page.tsx` · 200/872 | 200/599
- [x] UI105 · `(app)/(site)/settings/templates/callback/page.tsx` · 200/662 | 200/423
- [x] UI106 · `(app)/(site)/settings/templates/page.tsx` · 200/1226 | 200/987
- [x] UI107 · `(app)/(site)/settings/vpn/page.tsx` · 200/1428 | 200/1177
- [x] UI108 · `(app)/(site)/settings/webhooks/page.tsx` · 200/669 | 200/423
- [x] UI109 · `(app)/(site)/user/me/[[...tab]]/page.tsx` · 200/12347 | 200/12293
- [x] UI110 · `(app)/auth/activate/[code]/page.tsx` · 200/382 | 200/170 · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI111 · `(app)/auth/activate/page.tsx` · 200/393 | 200/181
- [x] UI112 · `(app)/auth/forgot/[token]/page.tsx` · 200/289 | 200/77 · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI113 · `(app)/auth/forgot/page.tsx` · 200/276 | 200/64
- [x] UI114 · `(app)/auth/login-required/page.tsx` · 200/256 | 200/44
- [x] UI115 · `(app)/auth/login/page.tsx` · 200/289 | 200/77
- [x] UI116 · `(app)/auth/native/invite-outcome/page.tsx` · 200/211 | 200/0 · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI117 · `(app)/auth/page.tsx` · 200/363 | 200/151
- [x] UI118 · `(app)/auth/verify-email/[code]/page.tsx` · 200/298 | 200/86 · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI119 · `(app)/integrations/social/[provider]/page.tsx` · 200/136 JS | 200/136 JS · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI120 · `(app)/no-workspace/page.tsx` · 200/169 JS | 200/169 JS
- [x] UI121 · `(app)/oauth/authorize/page.tsx` · 200/79 JS | 200/79 JS · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI122 · `(app)/setup/page.tsx` · 200/501 | 200/442
- [x] UI123 · `(extension)/modal/[style]/[platform]/page.tsx` · 200/103 HTTP 400 JS | 200/103 HTTP 400 JS · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI124 · `(provider)/provider/[p]/page.tsx` · 200/0 | 200/0 · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI125 · `(provider)/provider/add/page.tsx` · 200/468 | 200/468 · [Revisão local](FASE-0.md#revisão-das-dez-rotas)
- [x] UI126 · `share/analytics/[token]/page.tsx` · 200/38 | 200/38
- [x] UI127 · `share/calendar/[token]/page.tsx` · 200/5832 | 200/5896
- [x] UI128 · `share/campaign/[token]/page.tsx` · 200/11236 console | 200/11236 console
- [x] UI129 · `share/design/[token]/page.tsx` · 200/221 | 200/221

## 29 arquivos de funções, excluídos testes e índice

[Evidência F0-02](FASE-0.md). Em JOB, marcação indica conferência do registro e aprovação da suíte unitária homônima, sem afirmar execução externa. Para a validação operacional completa ainda é preciso observar falhas e efeitos em serviço. JOB022 corresponde a 43 filas. JOB028 é auxiliar. Base `apps/backend/src/inngest/functions/`. Um arquivo pode conter várias funções. Conferir o registro em index.ts e no handler. Para cada função anotar gatilho, escopo, repetição, falha, aviso e efeito observado.

- [x] JOB001 · `agent-digest.ts` · `TZ=America/New_York 0 7 * * 1`, `agent/digest-org` · 7 teste(s)
- [x] JOB002 · `analytics-backfill.ts` · `analytics/backfill` · 4 teste(s)
- [x] JOB003 · `analytics-collection.ts` · `TZ=UTC 0 2 * * *`, `analytics/sync-integration`, `analytics/sync-org` · 11 teste(s)
- [x] JOB004 · `autopost-process.ts` · `autopost/process` · 2 teste(s)
- [x] JOB005 · `campaign-tag-purge.ts` · `TZ=UTC 0 3 * * *` · 7 teste(s)
- [x] JOB006 · `comments-collection.ts` · `TZ=UTC * * * * *`, `comments/sync-org` · 7 teste(s)
- [ ] JOB007 · `comms-inbound.ts` · `comms/inbound.message` · sem suíte homônima
- [x] JOB008 · `comms-matrix-sync.ts` · `TZ=UTC * * * * *`, `comms/matrix.sync-one` · 8 teste(s)
- [x] JOB009 · `design-export.ts` · `media/design-export` · 2 teste(s)
- [x] JOB010 · `digest-email-daily.ts` · `TZ=America/New_York 0 9 * * *`, `digest/send-one` · 6 teste(s)
- [ ] JOB011 · `digest-email-weekly.ts` · `TZ=America/New_York 0 9 * * 1` · sem suíte homônima
- [x] JOB012 · `media-jobs-poll-job.ts` · `media/poll-job` · 2 teste(s)
- [x] JOB013 · `media-jobs-poll.ts` · `TZ=UTC * * * * *` · 2 teste(s)
- [x] JOB014 · `media-queue-artifact-purge.ts` · `TZ=UTC 15 * * * *` · 1 teste(s)
- [x] JOB015 · `media-render.ts` · `media/render` · 2 teste(s)
- [x] JOB016 · `missing-post-finder.ts` · `TZ=UTC 0 * * * *` · 5 teste(s)
- [x] JOB017 · `org-portability-export.ts` · `17 * * * *`, `org/portability.export` · 2 teste(s)
- [x] JOB018 · `org-portability-import.ts` · `org/portability.import` · 1 teste(s)
- [ ] JOB019 · `payments-expiry.ts` · `TZ=UTC 15 3 * * *` · sem suíte homônima
- [x] JOB020 · `payments-reminders.ts` · `TZ=UTC 45 3 * * *` · 2 teste(s)
- [x] JOB021 · `post-import-published.ts` · `post/import-published` · 2 teste(s)
- [x] JOB022 · `post-publish.ts` · `post/publish` · 90 teste(s)
- [x] JOB023 · `refresh-token.ts` · `integration/refresh-token` · 13 teste(s)
- [x] JOB024 · `retention-purge.ts` · `TZ=UTC 30 3 * * *` · 1 teste(s)
- [x] JOB025 · `send-email.ts` · `email/send` · 2 teste(s)
- [x] JOB026 · `streak-tracker.ts` · `streak/start` · 6 teste(s)
- [x] JOB027 · `template-store-submission.ts` · `template-store/submit` · 2 teste(s)
- [ ] JOB028 · `track-run.ts` · auxiliar de registro de execução · sem suíte homônima
- [x] JOB029 · `video-thumbnail.ts` · `media/video-thumbnail.generate` · 2 teste(s)

## Pós-Fase 0 (Fases 2–9, IDs novos)

Páginas criadas depois do levantamento original (12 novas; 129 → 141):

- [ ] UI130 · `(app)/(site)/brands/[id]/business/page.tsx` · briefing comercial (F3)
- [ ] UI131 · `(app)/(site)/brands/[id]/templates/page.tsx` · modelos brasileiros (F3)
- [ ] UI132 · `(app)/(site)/brands/[id]/research/page.tsx` · inteligência e estratégia (F5)
- [ ] UI133 · `(app)/(site)/brands/[id]/production/page.tsx` · estúdio de produção (F6)
- [ ] UI134 · `(app)/(site)/brands/[id]/pilot/page.tsx` · piloto automático (F7)
- [ ] UI135 · `(app)/(site)/brands/[id]/commerce/page.tsx` · comunidade, vendas e agência (F8)
- [ ] UI136 · `(app)/(site)/posts/operations/page.tsx` · operações de publicação (F4)
- [ ] UI137 · `(app)/conheca/page.tsx` · apresentação pública (F3)
- [ ] UI138 · `(app)/termos/page.tsx` · termos (F3/F9)
- [ ] UI139 · `(app)/privacidade/page.tsx` · privacidade (F3/F9)
- [ ] UI140 · `share/p/[id]/[slug]/page.tsx` · página pública de vendas (F8)
- [ ] UI141 · `share/portal/[token]/page.tsx` · portal do cliente da agência (F8)

Jobs Inngest criados depois do levantamento original: `pilot.ts` (tick/execução/aprendizado do piloto, F7) e os sweeps de billing `payments-expiry.ts`/`payments-reminders.ts` (F1) — conferir a lista vigente em `apps/backend/src/inngest/functions/index.ts`.
