# Fase 3 · Experiência brasileira e marcas

28/12/2026 · Kiri · base 00652c2 com alterações locais acumuladas. Sem publicação externa.

## Implementação

- F3-01. Identidade centralizada pelo modo Organicat. Nome nas telas de acesso, navegação, títulos, portal compartilhado e notificações. Logo e favicon aceitam caminhos locais configuráveis. Mantido o símbolo herdado como provisório, sem alterar a licença ou as atribuições.
- F3-02. Português brasileiro como padrão da instalação, preservando escolha explícita de idioma. Tradução do servidor vinculada à requisição, sem reutilizar o idioma de outra sessão. Catálogo pt complementado, datas localizadas e novos cadastros e marcas com fuso America/Sao_Paulo. E-mails de boas-vindas, ativação, confirmação, recuperação e convite em português. IA continua opcional.
- F3-03. Página /conheca com proposta, recursos atuais, planos mensais do catálogo do servidor, FAQ e cadastro. A raiz sem sessão abre a apresentação, preservando callbacks e convites. Links para termos, privacidade e fonte. Documentos legais aprovados são configuráveis; sem configuração, a página informa a pendência.
- F3-04. Aba Produtos e briefing por marca. Público, posicionamento, chamada para ação, restrições, produtos e referências com limites de tamanho, validação aninhada e isolamento da organização. Revisão otimista impede sobrescrever edição concorrente. A IA lê a revisão atual e filtra ofertas desativadas, não confirmadas ou vencidas. Preço vazio permanece desconhecido; limpar campos remove valores anteriores. O assistente do editor recebe a marca selecionada.
- F3-05. Aba Modelos brasileiros com restaurante, clínica/estética, imobiliária, e-commerce, infoproduto e serviço local. Texto, CTA e legenda editáveis, download de texto e criação de documento editável no Designer existente. Marca, fonte e cor do kit aplicadas, sem IA ou mídia externa. A legenda é baixada separadamente; exportação de imagem usa o fluxo existente do Designer.

## Persistência e configuração

Migração aditiva 20261228140000_brand_business_profile adiciona businessProfile e businessProfileRevision com defaults. Não modifica voz, acervo nem conteúdo anterior. Código anterior pode ignorar as novas colunas; não é necessário apagá-las para recuar a aplicação.

Variáveis opcionais de identidade NEXT_PUBLIC_ORGANICAT_LOGO_PATH e NEXT_PUBLIC_ORGANICAT_FAVICON_PATH recebem caminhos de arquivos em public/. Alterações exigem rebuild. ORGANICAT_TERMS_URL e ORGANICAT_PRIVACY_URL apontam para documentos HTTPS aprovados. ORGANICAT_SUPPORT_EMAIL define o endereço de resposta das boas-vindas.

## Verificações

Builds de produção do backend e frontend aprovados. Migração aditiva aplicada no banco persistente, sem instruções destrutivas. OpenAPI regenerado (582 caminhos, 288 schemas). Aplicação reiniciada com os artefatos finais. API e /conheca em HTTP 200; raiz sem sessão redireciona para a apresentação. [Registro sanitizado](evidencias/fase-3-kiri.json).

Somente compilação, revisão de migração e inicialização executadas neste bloco. Suítes completas, percurso visual, acessibilidade, exportação nos seis nichos e aceite integrado ficam para o fechamento, conforme orientação do usuário. Não confundir implementação com homologação.

## Pendências de aceite e lançamento

- Aprovação do logo, cores finais, domínio e remetente (D09).
- Termos e privacidade do operador, aprovados e configurados. As páginas de ausência de documento não são contratos.
- Fonte correspondente à revisão publicada precisa ser sincronizada antes de disponibilização externa. Nenhum push foi feito nesta etapa.
- Auditoria final de localização, estados, fuso por marca e formatos; conferir todos os e-mails e PDFs.
- Ensaio real de geração depende de chave BYOK. Integração Asaas continua pendente e não foi usada.

Esta fase não declara o produto pronto para lançamento. Os checkboxes de aceite permanecem abertos até a validação integrada.
