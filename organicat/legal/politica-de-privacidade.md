# Política de Privacidade — Organicat

> **RASCUNHO pendente de revisão jurídica do João — não publicar.**
> Versão `2026-12-29.1` · Vigência: 29/12/2026

## 1. Controlador e encarregado

Controlador: Axon Fusion Performance, CNPJ 51.993.816/0001-02, R. Rio Grande do Norte, 1435 – 708 – Funcionários – Belo Horizonte/MG. Encarregado pelo
tratamento de dados (DPO): Encarregado de Proteção de Dados — Axon Fusion Performance, privacidade@organicat.memly.site. Para dados
que você insere sobre seus próprios clientes/contatos (CRM, páginas de
venda), você é o controlador e nós somos operadores — ver o
[DPA](dpa-acordo-de-tratamento-de-dados.md).

## 2. Dados tratados e finalidades

| Dados | Finalidade | Base legal (LGPD) |
|---|---|---|
| Nome, e-mail, senha (hash), perfil | Criar e proteger a conta | Execução de contrato |
| Organizações, marcas, conteúdo, mídias, agenda | Operar o Serviço | Execução de contrato |
| Tokens de canais sociais e chaves BYOK (cifrados) | Publicar e gerar conteúdo a seu pedido | Execução de contrato |
| Dados de cobrança (via Asaas) | Cobrar planos e emitir documentos fiscais | Contrato e obrigação legal |
| Registros de aceite (versão, data, origem, hash de IP) | Provar consentimentos | Obrigação legal / legítimo interesse |
| Logs de segurança e auditoria sem conteúdo pessoal | Segurança e prevenção a fraude | Legítimo interesse |
| E-mails de produto/marketing (opcional) | Novidades e ofertas | Consentimento (revogável) |
| Rastreamento em páginas públicas (opcional) | Medir visitas/conversão da página | Consentimento do visitante |
| Leads de páginas públicas (nome, e-mail/telefone enviados no formulário) | Permitir o contato da marca responsável pela página | Consentimento do titular, confirmado por double opt-in (ver §5) |

Não vendemos dados pessoais. Não usamos seu conteúdo para treinar modelos
próprios. Provedores de IA BYOK recebem apenas o conteúdo necessário ao
recurso que você acionar, com a sua chave.

## 3. Compartilhamento

Compartilhamos apenas com: (a) processador de pagamentos Asaas;
(b) provedores de infraestrutura Cloudflare (DNS/CDN/páginas) e provedor de e-mail [a definir]; (c) redes
sociais e provedores de IA/mídia que você conectar; (d) autoridades, quando
exigido por lei. Subprocessadores atuais: Asaas (pagamentos), Cloudflare (DNS, CDN e hospedagem das páginas públicas) e provedor de e-mail [a definir]; esta lista é mantida atualizada nesta página.

## 4. Seus direitos (LGPD art. 18)

Você pode, no produto ou por privacidade@organicat.memly.site: confirmar o
tratamento, acessar e exportar seus dados (JSON e exportação cifrada da
organização), corrigir dados, revogar consentimentos opcionais (marketing e
rastreamento) e solicitar a exclusão da conta ou da organização. Termos e
esta Política são condição de uso: revogá-los equivale a encerrar a conta.
Respondemos em até 15 dias. Você também pode peticionar à ANPD.

## 5. Exclusão e retenções

**Retenção após o cancelamento:** cancelada a assinatura, os dados da
organização são mantidos por **90 dias** contados do cancelamento ou do fim
do período já pago (o que ocorrer por último, incluído eventual período de
graça), para permitir retorno ou exportação. Decorrido esse prazo, os dados
da organização são excluídos automaticamente, salvo retenção por obrigação
legal ou determinação de autoridade (legal hold) e as retenções mínimas
abaixo. A exclusão a pedido do titular, a qualquer tempo, não depende desse
prazo.

**Double opt-in de leads:** quem preenche o formulário de uma página pública
e aceita ser contatado recebe um link de confirmação no e-mail informado.
O contato pela marca só é permitido **depois** dessa confirmação; sem ela, o
cadastro fica pendente e não é usado para contato. O link expira em 72 horas
e pode ser reenviado com limites de frequência.

Confirmada a identidade e o escopo, excluímos os dados do banco, das mídias
e das filas (jobs pendentes). Mantemos apenas:

- **Tombstone de exclusão** (hash sem dados pessoais): prova da exclusão e
  reaplicação caso um backup anterior seja restaurado;
- **Registros fiscais/financeiros** pelo prazo legal aplicável [confirmar];
- **Hash antiabuso de trial** (sem e-mail/IP em claro) enquanto o trial existir;
- **Logs de segurança** por até 180 dias, salvo investigação;
- **Backups cifrados** em rotação máxima de 35 dias, usados só para
  continuidade — exclusões são reaplicadas após qualquer restauração.

## 6. Segurança

Criptografia em trânsito (HTTPS) e de segredos em repouso, controle de acesso
por organização e papel, auditoria de ações sensíveis, logs sem segredos e
verificações contínuas de saúde. Nenhum sistema é infalível: incidentes com
risco relevante serão comunicados a você e à ANPD nos prazos legais.

## 7. Cookies

Cookies essenciais de sessão/autenticação. Cookies de rastreamento apenas com
consentimento, quando existirem. [Detalhar após definir analytics.]

## 8. Crianças e adolescentes

O Serviço não é destinado a menores de 18 anos.

## 9. Alterações

Alterações materiais geram nova versão e pedido de reaceite no produto.

## 10. Idioma

Esta Política e as páginas públicas do Serviço (venda, portal do cliente,
aprovação/revisão por link e calendário público) são oferecidas no
lançamento somente em português brasileiro (pt-BR); traduções poderão
ser disponibilizadas depois, prevalecendo o texto em português.
