# Integrações e homologação

[Guia do produto](../PLAYBOOK.md) · [Aceite](ACEITE.md) · [Registro por fornecedor](REGISTROS.md)

Os itens abaixo são requisitos e investigações. Não há credencial, aprovação pública, preço atual ou capacidade externa confirmada por este documento. Antes de implementar, consultar documentação oficial vigente e registrar URL, data, versão, limites e resultado por modalidade.

## Asaas

Ler [contrato do repositório](../agents/providers/payments.md), [guia humano](../docs/developer-docs/payment-providers.md) e [cobrança](../agents/billing.md). Reutilizar PaymentsService, contratos de eventos e reconciliação. Tratar identificadores de ambiente, cliente, assinatura, fatura e pagamento separadamente.

1. Criar conta de sandbox, separar credenciais e callback de teste. Identificar campos brasileiros obrigatórios, validação, política de armazenamento e forma de checkout que evite receber dados brutos do cartão.
2. Conferir preço ativo no servidor e gerar pedido idempotente vinculado à organização. Exibir vencimento, valor e método. Para Pix e boleto distinguir emissão recorrente de cobrança e débito automático autorizado. Não anunciar modalidade sem prova.
3. Verificar autenticidade do webhook pelo método oficial, validar formato e vínculo, deduplicar atomicamente por ambiente, fornecedor e evento. Conciliar assinatura, valor e cobrança atuais. Não liberar acesso pelo redirecionamento do navegador.
4. Persistir transição e efeito uma vez. Evento antigo não reabre acesso indevido. Falha transitória de consulta conserva possibilidade de processamento posterior. Conferir divergências em rotina de reconciliação.
5. Pagamento confirmado habilita o plano aplicável. Falha da mensalidade inicia uma janela de graça sem extensão por repetição. Avisar antes e no vencimento. Ao fim de cinco dias suspender, preservar dados e liberar após regularização confirmada.
6. Exibir faturas e prévia da mudança. Definir política de proporcionalidade, crédito e arredondamento antes de cobrar. Cancelar ao fim do período, testar desistência e recontratação. Validar também estorno, contestação e pagamento de fatura antiga após troca.
7. Preservar os adaptadores originais. Decidir quais aparecem no Brasil. Registrar resultados F1 separadamente para Pix, boleto e cartão.

## OAuth e redes

Para cada integração documentar cadastro do aplicativo, conta elegível, URLs por ambiente, retorno real no código, escopos mínimos por função, consentimento, teste com conta restrita, evidências em vídeo, revisão, publicação, renovação e revogação. Conferir termos, privacidade, exclusão e restrições de distribuição antes de solicitar revisão pública. Usar fluxo oficial do adaptador e validar state, vínculo e retorno. Renovação e reconexão devem preservar o destino correto.

| Rede | Pacote a inspecionar em libraries/providers | Prova prioritária | Estado |
|---|---|---|---|
| Instagram | instagram e instagram-standalone | Comparar fluxos elegíveis, Reel, capa e status final | Pendente |
| Facebook | facebook | Seleção de página, vídeo e comentário | Pendente |
| Threads | threads | Identidade, sequência e resposta | Pendente |
| TikTok | tiktok | Consentimento, controles do criador e resultado assíncrono | Pendente |
| YouTube | youtube | Autorização Google, envio, visibilidade e quota | Pendente |
| LinkedIn | linkedin e linkedin-page | Separar pessoa e organização | Pendente |
| X | x | Plano de API, mídia, texto e leitura de resultado | Pendente |
| Pinterest | pinterest | Seleção de pasta, arte e link | Pendente |

Priorizar investigação de Meta, Google e TikTok por risco de espera externa. Para cada rede registrar capacidades de publicar, consultar, importar, analisar, comentar e enviar mensagem como disponível, restrita, indisponível ou desconhecida. Não automatizar ações proibidas ou sem permissão. Separar revisão do app de conexão individual e de publicação real.

## BYOK e dados

- Homologar separadamente OpenAI, Anthropic, Gemini, OpenRouter, fal, Replicate e ElevenLabs. Registrar nome do pacote, criação e revogação de chave, saldo quando disponível, modalidades, modelos, idioma, tempo, unidade, custo e teste mínimo autorizado. Não presumir que todo provedor cobre todas as categorias.
- Tela em português mostra guia, verificação de conexão, estado mascarado, modelo recomendado e alternativa autorizada. Distinguir chave inválida, falta de saldo, limite, indisponibilidade e configuração incompatível. Avisar antes de teste com custo.
- Entrada da chave apenas no cadastro ou rotação. Após envio seguro, limpar formulário. Proibir retorno do segredo, persistência no navegador, telemetria, inclusão em prompts e logs. Verificar que exportações e backups têm tratamento compatível com cada finalidade.
- Validar permissões de uso comercial de mídia, voz, avatar e referências. Identificar fonte, proprietário, território, validade e restrições. Interromper uso vencido.
- Estimar cobertura, custo de consultas e licenças do radar por país e plataforma com amostras autorizadas. Marcar lacunas. Não contabilizar acesso a dados como incluído no BYOK sem prova.

## Comércio e relacionamento

Fila de avaliação, ainda sem compromisso de disponibilidade. Para cada conector criar subcaso de F8-04, registrar dono, eventos, autenticação, repetição, desvinculação e teste. Aprovar escopo inicial conforme demanda e custo.

- Atendimento: WhatsApp Business Platform, mensagens e comentários permitidos pelas redes.
- Produtos digitais: Hotmart, Kiwify, Eduzz e Monetizze.
- Lojas: Shopify, WooCommerce e Nuvemshop.
- Pagamentos de clientes: Asaas e Stripe em contexto separado da assinatura da Organicat.
- CRM e automação: RD Station, HubSpot, n8n, Make e webhooks.

Deduplicar conversões ao receber o mesmo pedido de mais de uma fonte. Guardar vínculo e motivo de atribuição. Opt-out impede nova comunicação aplicável. Mostrar indisponibilidade de métricas em vez de inventar zeros.

## Preparação da Fase 4

[Aplicativos OAuth, callbacks e roteiro por rede](CANAIS-OAUTH.md). O roteiro registra dependências; nenhum aplicativo ou canal externo foi homologado nesta etapa.

## Fontes da Fase 5

O cadastro registra declarações de autorização e custo, sem certificar contratos. RSS/Atom só coleta metadados/textos por solicitação explícita; fontes privadas com credenciais na URL não são aceitas. Dados de redes exigem aplicativos e permissões da Fase 4, fornecedor licenciado ou exportação autorizada. Sem esses acessos, operar com referências manuais e acervo próprio. A comparação exige janela e métrica verificadas; dados de RSS e contadores próprios sem horário confiável não são tratados como medições comparáveis. [Detalhes](FASE-5-KIRI.md).
