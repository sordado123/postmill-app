# Fase 0 · auditoria do Postmill

> **Documento histórico (pré-Fase 0), superado.** O estado vigente está em [projectstate](../projectstate.md) e [FASE-0.md](FASE-0.md); a tabela de saída abaixo não é o estado atual. Mantido como registro da inspeção original (auditoria de docs D-11, 28/12/2026).

[Estado](../projectstate.md) · [Inventário](INVENTARIO.md) · [Testes](TESTES.md)

**Relatório preliminar estático.** Não houve validação de cadastro, telas ou publicação. A tentativa anterior não obteve resposta do motor Kiri. Confirmar a situação atual. Utilizar exclusivamente o contexto kiri para contêineres. Não iniciar Docker Desktop nem trocar de contexto global.

## O que já sabemos

| Evidência local | Consequência a verificar |
|---|---|
| [Manifesto](../package.json) pede Node 24 e fixa pnpm 10.34.4. Na primeira inspeção o host tinha Node 22 | Usar ambiente compatível antes de instalar dependências |
| [Compose raiz](../docker-compose.yaml) usa latest, depende de REDIS_URL e não inclui serviço Inngest | Não representa o conjunto completo para validar o código da revisão local |
| [Desenvolvimento](../docker/docker-compose.dev.yaml) inclui PostgreSQL 17, Redis 7 e Inngest no perfil jobs | Inngest chama postmill-app:3000. Garantir nome resolvível na mesma rede |
| [Complemento da aplicação](../docker/docker-compose.dev-app.yaml) configura START_FRONTEND=false e expõe apenas 3000 | Planejar frontend à parte ou composição local revisada no Kiri |
| [Entrada de desenvolvimento](../docker/dev-entrypoint.sh) chama prisma-db-push, que aceita perda de dados no script raiz | Somente banco descartável. Não usar infraestrutura compartilhada. Validar migrações em banco novo separado |
| [Catálogo](../libraries/nestjs-libraries/src/database/prisma/subscriptions/pricing.ts) define quatro níveis internos e SELF_HOST_PLAN AGENCY | Verificar modo comercial ativo antes de testar cotas. Não confundir self-host com plano contratado |
| [Guia de cobrança](../agents/billing.md) descreve retorno a STARTER após graça | Risco de permitir gravação após expiração. Testar API e job, além da interface |
| [Job de publicação](../apps/backend/src/inngest/functions/post-publish.ts) contém checagem de plano, reivindicação, notificações e resultado incerto | Injetar queda após aceite antes de afirmar que não duplica |
| Arquivo de idioma pt, adaptadores sociais e criptografia presentes | Verificar cobertura brasileira, credenciais, rota de dados e capacidades por fornecedor |
| [Playwright](../e2e/playwright.config.ts) usa site público por padrão | Exigir origem local explícita e revisar setup e URLs absolutas antes de executar |

## Procedimento de auditoria

1. Registrar SHA, ramo, estado do Git, versões e recursos disponíveis. Verificar Kiri sem alterar outros ambientes.

~~~powershell
git rev-parse HEAD
git status --short --branch
docker --context kiri version
docker --context kiri ps
docker --context kiri compose -f docker/docker-compose.dev.yaml -f docker/docker-compose.dev-app.yaml --profile jobs config --services
~~~

2. Se o motor estiver inacessível, registrar bloqueio e recuperar apenas Kiri. Verificar colisões de nomes fixos, portas, volumes e redes. Isolar dados e restringir portas locais. Não reutilizar banco anterior.
3. Ler [README](../README.md), [documentação](../docs), [arquitetura](../ARCHITECTURE.md), [ambiente](../.env.example), apps, bibliotecas, catálogo, provedores, registros, migrações e tarefas. Registrar escopo realmente revisado por área e divergências.
4. Preparar configuração local ignorada pelo Git. Definir URLs de navegador e servidor, DATABASE_URL e REDIS_URL da rede correta, JWT_SECRET e ENCRYPTION_KEY exclusivos. Confirmar USE_INNGEST, INNGEST_DEV e INNGEST_BASE_URL conforme topologia. Não copiar configuração real para exemplos. Desativar envios externos ou usar simuladores.
5. Validar configuração efetiva sem imprimir valores sensíveis. Só então iniciar no Kiri o conjunto revisado. A composição acima é uma inspeção, não uma receita de instalação homologada. Conferir API, frontend, banco, Redis e função registrada em Inngest. Registrar os comandos que de fato funcionarem para o futuro README.
6. Criar conta local, segunda organização, administrador, editor, leitor e convidado conforme papéis existentes. Usar caixa de correio de teste. Percorrer o [inventário](INVENTARIO.md), menus, diálogos, cobrança, permissões, e-mails, erros e estados sem dados.
7. Rodar a linha de base de [testes](TESTES.md) e registrar resultados. Executar apenas integrações controladas. Conservar evidência sanitizada fora de dados públicos.
8. Entregar o relatório abaixo antes de iniciar alterações funcionais. Não declarar cobertura integral se faltar acesso a qualquer seção.

## Relatório de saída a preencher

Revisão, ambiente, datas, cobertura por perfil, páginas exercitadas/total, funções registradas/validadas, suítes e limitações.

| Área e ID | Funciona, defeito, inglês, lacuna ou bloqueio | Passos e evidência | Gravidade | Reutilizar, ajustar ou criar | Fase e esforço revisto |
|---|---|---|---|---|---|
| A preencher | Pendente | — | — | — | — |

Finalizar com riscos de lançamento, dependências externas, estimativa revista por fase e critérios para começar a Fase 1.
