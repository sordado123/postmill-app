# Fase 5 · Inteligência e estratégia

28/12/2026 · Kiri · base 00652c2 e alterações locais acumuladas. Sem publicação externa.

## Implementação

- Fontes manuais, RSS/Atom autorizado e acervo publicado da marca. Cada fonte registra origem, permissão, validade, custo declarado e unidade/período. Custo ausente permanece desconhecido. Desabilitação ou revogação impede novas importações e uso automático das referências.
- Coleta RSS limitada a textos/metadados, 50 itens e 2 MiB por leitura; usa safeFetch, timeout e rejeição de DTD/entidades. Não baixa vídeos, imagens ou áudios externos. Importação manual aceita até 100 observações por chamada; capturas repetidas são deduplicadas.
- Radar mostra formatos, assuntos e frequência das fontes cadastradas. Compara visualizações do mesmo perfil, fonte, formato e janela declarada, com tolerância de medição de 15% ou duas horas. Exige três publicações distintas na base; não transforma dados ausentes em zero nem inventa métricas de RSS.
- Banco de ideias com abordagem própria, proveniência, edição, descarte e seleção justificada diante de alertas. Revisão textual local distingue ritmo não verificado, semelhança textual e afinidade com a marca. IA é opcional, com solicitação explícita e chave da organização; não afirma ter assistido a vídeos.
- Estratégia de sete dias com pilares, meta e métrica, datas sazonais, fuso da marca, campanha e estimativa de custo. Replanejamento preserva pautas fixadas, aprovadas e editadas manualmente, além dos dias já ocupados no calendário. Contexto antigo ou fonte indisponível gera sinalização.
- As propostas aparecem no calendário e na aba Inteligência e estratégia da marca. Aprovação nesta área é para produção. Não cria mídia, não agenda envios e não altera publicações existentes.

## Persistência e limites

Migração aditiva 20261228180000_research_strategy cria cinco tabelas. Mantém objetos legados do banco, sem remoções. Operações isoladas por organização/marca e revisões otimistas protegem edições concorrentes.

Até 50 fontes e 1.000 ideias por marca. O radar trabalha com as últimas 500 observações; a interface não representa cobertura global das redes. O planejador cria uma pauta por dia, da qual as etapas seguintes podem derivar peças e versões. Estimativas das pautas não reservam saldo e não incluem automaticamente licenças, dados ou uso das chaves fora da plataforma.

## Verificação mínima

Builds de produção do backend e frontend aprovados. Em PostgreSQL descartável, conferidos escopo de fonte, deduplicação de importação, base de três publicações distintas e multiplicador 6×, preservação de pauta manual/fixada, recusa de revisão antiga e bloqueio de fonte revogada. Nenhuma chamada externa. Testes completos e inspeção visual integrada permanecem para o fechamento.

Migração aplicada no banco persistente, OpenAPI regenerado (601 caminhos e 303 schemas) e aplicação reiniciada com os artefatos finais. Tela da marca, workspace e calendário responderam HTTP 200. [Execução sanitizada](evidencias/fase-5-kiri.json) e [conferência isolada](evidencias/fase-5-nucleo.json). O banco descartável foi removido após a conferência.

## Acesso externo pendente

- Informar feeds/fontes autorizados, cobertura desejada, licença aplicável, validade e preço/unidade do contrato. Valores e direitos declarados no cadastro não são homologação do fornecedor.
- Dados reais das redes dependem dos aplicativos, permissões e contas da Fase 4 ou de fornecedor/exportação autorizado. Não há scraping de redes implementado ou contratado nesta fase.
- Análise real com IA depende de chave BYOK e custo autorizado. Nenhuma análise paga foi executada.
- Asaas e aprovações D09 seguem pendentes. Nenhum envio ao GitHub ou lançamento público foi realizado.
