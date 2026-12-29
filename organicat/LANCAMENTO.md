# Checklist de lançamento da Organicat (F9-07)

> **Não lançar com item bloqueante aberto.** Cada item só fecha com evidência
> (link, log, print, registro), não com intenção. Estado em 28/12/2026:
> código local validado em fatias, incluindo as decisões D15–D19 de
> 28/12/2026 (anual 10×, posts Agência/Agência+, gates F5–F8, retenção
> 90d + double opt-in, pt-BR no lançamento); **sem VPS, sem domínio, sem
> conta Asaas, sem reviews OAuth, sem jurídico fechado**, cópia recebida no PC e 177 migrações aplicadas no banco persistente de desenvolvimento. [Conferência no Kiri](evidencias/fechamento-funcional-kiri.json). Deploy/backup: [DEPLOY.md](DEPLOY.md).

## Bloqueantes — infraestrutura

- [ ] VPS contratada e endurecida (SSH por chave, firewall 22/80/443,
      atualizações automáticas de segurança, usuário de deploy).
- [ ] Domínio registrado e DNS apontando para a VPS; HTTPS válido via
      Caddy/ACME, renovação automática confirmada no ensaio.
- [ ] Ensaio completo em VPS de teste com o Compose de
      `deploy/docker-compose.organicat.example.yaml`: subir do zero,
      healthchecks, cadastro/login, upload, job Inngest, webhook sandbox.
- [ ] Imagens fixadas por digest (app por SHA do commit; caddy/postgres/
      redis/alpine por digest, não tag móvel).
- [ ] `validar-env.sh .env` verde em modo produção; `.env` com `chmod 600`,
      fora do git, segredos gerados para produção (nenhum reaproveitado de dev).
- [ ] `TRIAL_SIGNAL_SALT` de produção definido (≥ 32, aleatório) e guardado
      no cofre — sem ele o trial desativa; rotacionar invalida anti-abuso.
- [ ] `ENCRYPTION_KEY` definido desde o primeiro deploy e no cofre, junto de
      `JWT_SECRET` e das chaves de backup (fora da VPS e fora do backup).
- [ ] Backup diário externo rodando (cron ou systemd, um só), criptografado
      (`age`/`gpg`), com retenção definida e alerta de falha chegando em
      alguém. RPO/RTO alvo registrados.
- [ ] **Restore ensaiado** em ambiente isolado a partir do backup externo,
      cronometrado e registrado (ver runbook no DEPLOY.md).
- [ ] Monitoramento e alerta: app fora do ar, fila envelhecendo, disco,
      falha de backup, erro de cobrança (ver tabela em OPERACAO.md).

## Bloqueantes — cobrança (Asaas)

- [ ] Conta Asaas criada (hoje: **não existe**) e homologação em **sandbox**
      concluída: assinatura, Pix/boleto/cartão, webhook, upgrade/downgrade
      com prorrata, cancelamento, inadimplência/bloqueio, estorno.
- [x] Preços e cotas decididos pelo João em 28/12/2026: mensal
      R$ 49/149/399/799, anual 10× o mensal desde o lançamento (D15) e
      posts/mês Agência 3.000 / Agência+ 10.000 (D16), no catálogo local.
      Venda segue bloqueada pela homologação Asaas sandbox acima.
- [ ] Troca sandbox → produção só no dia do lançamento, com
      `ASAAS_ENV=production`, chaves de produção e webhook de produção
      testado com transação real de valor mínimo e estorno.
- [ ] Quem envia e-mail de cobrança definido (Asaas ou Organicat) e testado;
      nota fiscal/obrigação tributária definida com o jurídico/contador.

## Bloqueantes — canais e OAuth

- [ ] Apps OAuth próprios criados por canal que for oferecido no lançamento
      (Meta/Instagram/Facebook/Threads, Google/YouTube, TikTok, X, LinkedIn…)
      com redirect URIs do domínio final — ver CANAIS-OAUTH.md.
- [ ] **Reviews/aprovações das plataformas** concluídos para os canais do
      lançamento (prazos são das plataformas; começar cedo). Canal sem
      review aprovado não entra no lançamento, ou entra só BYOK com aviso claro.
- [ ] Termos de cada plataforma conferidos (uso permitido, limites, marca);
      nenhum canal anunciado como suportado sem teste ponta a ponta.

## Bloqueantes — produto, jurídico e LGPD

- [ ] Termos de uso e política de privacidade revisados por jurídico,
      publicados nas URLs de `ORGANICAT_TERMS_URL`/`ORGANICAT_PRIVACY_URL`;
      e-mail de suporte real em `ORGANICAT_SUPPORT_EMAIL`.
- [ ] LGPD: bases de tratamento, exportação e exclusão de dados testados em
      org sintética; encarregado/canal do titular definido. (Retenção de
      90 dias pós-cancelamento decidida e implementada localmente — D18;
      falta o teste integrado acima.)
- [x] **Double opt-in** obrigatório decidido (D18, 28/12/2026) e
      implementado localmente na VM: token de confirmação só como hash,
      validade de 72h; retenção pós-cancelamento de 90 dias com purge e
      `LegalHold` também implementados localmente.
- [ ] Double opt-in e purge de retenção testados de ponta a ponta no aceite
      integrado (migrações aplicadas, e-mail real) antes de qualquer
      campanha/convite em massa; consentimento de tracking só após opt-in.
- [ ] Fonte correspondente AGPL acessível: link público para o código-fonte
      exato da revisão em produção (fork modificado), LICENSE e avisos
      preservados — ver seção Organicat no README.
- [ ] Cadastro aberto só no fim: `DISABLE_REGISTRATION=false` é o último
      passo, depois de smoke tests em produção com conta interna.

## Bloqueantes — release e qualidade

- [x] Política do lockfile aprovada no PC e conferência offline do lockfile no Kiri.
- [ ] Instalação limpa com pnpm install --frozen-lockfile na revisão de lançamento.
- [x] OpenAPI regenerado pelo backend compilado. [Evidência da revisão](evidencias/revisao-muse-kiri.json).
- [ ] Conferir compatibilidade dos contratos na revisão final de lançamento.
- [ ] Bateria de testes da revisão verde (unitários + integração relevantes)
      e typecheck/build de produção limpos, registrados com a revisão.
- [ ] Versão/tag da imagem = SHA deployado; plano de rollback ensaiado
      (voltar tag anterior sem retroceder banco).
- [ ] README e docs de operação conferidos contra o que foi realmente
      ensaiado (comandos comprovados, não aspiracionais). (pt-BR somente no
      lançamento já declarado no README/legal — D19.)
- [ ] Migrações escritas aplicadas no ambiente de ensaio/produção (incl.
      retenção/`LegalHold`/double opt-in) e cópia do trabalho da VM para o
      PC do João feita e validada lá (builds, suítes, aceite integrado).

## Ordem sugerida do dia do lançamento

1. Backup manual + verificar checksum. 2. Subir imagem final com cadastro
fechado. 3. Smoke tests (login, upload, job, webhook). 4. Asaas produção +
transação mínima + estorno. 5. Abrir cadastro para um grupo pequeno.
6. Monitorar fila, erros e cobrança por 24–48 h antes de divulgar amplo.
Se algo crítico falhar: fechar cadastro, pausar envios/cobranças afetadas,
voltar a tag anterior e comunicar — nessa ordem.
