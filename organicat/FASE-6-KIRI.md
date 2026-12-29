# Fase 6 · Estúdio e produção em lote

28/12/2026 · Kiri · base 00652c2 e alterações locais acumuladas. Sem publicação externa.

## Entrega

A aba **Estúdio de produção**, dentro de cada marca, conecta receitas, storyboard, acervo autorizado, Designer e agenda. As pautas da Fase 5 têm atalho para produção e conservam o vínculo com suas fontes. Alterações na marca ou nas permissões das fontes exigem nova revisão; fonte indisponível bloqueia preparação e aprovação.

- **F6-01:** receitas faceless e de produto com estilo, restrições, voz/provedor explícito, instruções de pronúncia, fonte, cores, volume, formato e estimativa em real. Cada peça recebe uma cópia independente da receita.
- **F6-02:** tema, objetivo, gancho, fatos/fontes, legenda e cenas editáveis. Storyboard guiado para editorial e demonstração de produto; permite adicionar, remover e ordenar cenas, registrar evidências e estimar duração pela narração. Estimativa não comprova sincronização.
- **F6-03:** seletor de arquivos existente, registro de titularidade/licença, termos, validade e revogação. Arquivos próprios vêm antes de geração opcional. Aprovação, exportação e envio revalidam organização, disponibilidade e direitos, inclusive referências, originais e máscaras adicionados no Designer. Não baixa mídia de terceiros.
- **F6-04:** narração opcional por cena, com consentimento de custo e provedor escolhido, usando a integração BYOK existente. Arquivo gerado fica no histórico/acervo e exige registro dos termos antes do uso. Cortes, duração, início do áudio, volume e texto são editáveis por cena; a conferência de sincronização é humana, sem alegação de alinhamento automático por palavra. Não adiciona música automaticamente.
- **F6-05:** documentos nativos com camadas, prévia, capa separada, roteiro/legenda em TXT, exportação de imagens e renderização de vídeo existente. Aprovação vinculada ao documento, contexto, revisão e licenças. Exportação usa a aprovação vigente; uma revisão nova conserva as anteriores. Envio cria um rascunho durável e único na agenda, sem sobrescrever rascunhos anteriores. Canal, data e aprovação de publicação seguem no compositor da Fase 4.
- **F6-06:** arte, carrossel, Story, Reel, texto, capa, cortes de material autorizado e versão horizontal. O limite nativo permanece **180 segundos por versão**; vídeos acima disso não foram implementados. Cada formato tem seu próprio documento editável.
- **F6-07:** lotes de até 30 peças, seleção de subconjunto, preparação local sequencial, interrupção após a peça atual, pausa/retomada individual, histórico por operação e reaproveitamento por revisão/conteúdo. Geração paga não é disparada pelo lote de preparação. Operação enviada ou com resultado incerto não é reenviada cegamente.

## Custos e limites

Estimativas por peça são declaradas pelo usuário, em centavos de real, com justificativa. O painel soma valores conhecidos e conta peças sem estimativa; desconhecido permanece desconhecido. Custos reais de provedores continuam nos registros de uso existentes. Reserva/orquestração comercial integrada pertence à Fase 7. Exportações de vídeo preservam as franquias existentes; armazenamento mantém sua cota.

Até 100 receitas, 300 peças, 1.000 materiais autorizados por marca, 30 cenas e 180 segundos por peça. Uma pausa impede novas operações; não cancela uma chamada já aceita por provedor nem um render já iniciado. Operações incertas exigem reconciliação com o histórico, provedor e acervo; não há botão de repetição automática com risco de cobrança duplicada.

## Verificação e estado

Builds de produção do backend e frontend aprovados. Migração aditiva aplicada no banco persistente e em banco descartável, com guard de alterações destrutivas aprovado. Conferidos contrato nativo dos sete formatos visuais, escopo por organização, revisão otimista, deduplicação de lote, claim único de operação e inserção durável do rascunho. Banco descartável removido.

OpenAPI regenerado: 616 caminhos e 311 schemas. Aplicação reiniciada com os artefatos finais; saúde, tela e workspace responderam HTTP 200. O fluxo mínimo de texto criou a peça, aprovou, marcou exportação e entregou o mesmo rascunho em dois envios à agenda; fixtures removidas. Não equivale à homologação de render, áudio real ou inspeção visual integrada. [Execução](evidencias/fase-6-kiri.json) e [conferência isolada](evidencias/fase-6-nucleo.json).

Aceite completo de F6-01 a F6-07 e suítes completas permanecem abertos para o fechamento integrado, conforme orientação do usuário. Esta entrega não declara o produto homologado.

## Dependências

- Chaves e vozes dos provedores BYOK, autorização de gasto e termos de uso para homologar narração e geração visual reais. Nenhuma chamada paga foi realizada nesta fase.
- Arquivos próprios ou licenciados, autorizações de imagem/voz, validade e restrições reais. O registro de direitos é uma declaração do operador, não uma verificação jurídica automática.
- Apps, contas, permissões OAuth e HTTPS da Fase 4 para publicar efetivamente nas redes. O estúdio entrega um rascunho revisável à agenda.
- Asaas e identidade/documentos finais continuam pendentes nas fases anteriores. Não são necessários para editar e produzir localmente com arquivos autorizados.
- Ampliação técnica do renderizador para vídeos acima de 180 segundos e automação diária/orçamento/revisões automáticas da Fase 7 permanecem fora do que está funcionando nesta entrega.
