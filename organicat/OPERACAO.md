# Operação e liberação

[Estado](../projectstate.md) · [Modelos de relatório](REGISTROS.md)

Plano de validação futura. A configuração VPS ainda não foi implementada nem restaurada. Kiri é o único motor local. O destino de produção precisa de autorização própria.

## Preparar uma versão

1. Congelar revisão, dependências, imagens por versão ou digest, fontes correspondentes, migrações, configurações exigidas e plano de retorno. Confirmar compatibilidade com a versão anterior.
2. Conferir planos, preços, sandbox separado, OAuth, credenciais por ambiente, canais habilitados e automações inicialmente pausadas. Preservar LICENSE e avisos. Link de fonte deve abrir a revisão modificada efetivamente oferecida. Verificar privacidade e termos com revisão especializada.
3. Ensaiar do zero em VPS de teste com Compose, Caddy, aplicação, PostgreSQL, Redis, Inngest e armazenamento persistente. Validar domínio, HTTPS, renovação, URLs internas, assinatura de eventos e isolamento de serviços internos. Conferir permissões do trabalhador de mídia.
4. Testar migrações em cópia isolada e backup antes da aplicação. Usar o fluxo de migração documentado pelo projeto. Não usar db push de desenvolvimento em banco compartilhado.
5. Aplicar testes de saúde, cadastro, leitura, criação, publicação simulada e restauração. Registrar duração, filas e versão. Liberar gradualmente por marca após aceite. Atualizar README com comandos comprovados.
6. Se houver regressão crítica, pausar envios, geração e novas cobranças afetadas. Preservar recepção durável e conciliação de eventos. Retornar à imagem compatível ensaiada. Não retroceder banco sem avaliar escritas posteriores.

## Monitoramento

| Sinal | Investigar primeiro | Contenção |
|---|---|---|
| Aplicação indisponível | Saúde da API, frontend, banco e Redis | Retirar versão com falha e preservar dados |
| Fila envelhecendo | Registro no Inngest, trabalhadores e erro por função | Conter gatilhos, retomar apenas efeitos seguros |
| Publicação incerta | ID da ocorrência, registro remoto e retorno da rede | Suspender repetição e avisar usuário |
| Divergência de cobrança | Evento, vínculo, fatura e consulta ao fornecedor | Conciliar antes de alterar acesso |
| Gasto anormal | Operação, modelo, reservas e chamadas em trânsito | Pausar novas gerações e preservar recibos |
| Disco ou memória sob pressão | Uploads, rendições temporárias, retenção e concorrência | Reduzir carga e ampliar capacidade sem apagar originais |
| Falha de backup | Data, tamanho, destino externo e leitura | Reexecutar em destino íntegro e validar restauração |

Logs estruturados devem conter momento, ambiente, revisão, correlação, função, etapa, duração, tentativa e classe de erro. Remover chaves, cookies, URLs assinadas, conteúdo privado e dados pessoais desnecessários. Definir limites e destinatários a partir da linha de base. Ensaiar disparo e encerramento do alerta.

## Cópia externa e restauração

- Diariamente criar cópia consistente do PostgreSQL, originais de mídia, projetos, configurações e estado persistente necessário à retomada. Inventariar o papel de Redis e Inngest antes de decidir estratégia de recuperação. Proteger chaves de recuperação separadamente.
- Criptografar, transferir para destino fora da VPS, verificar leitura e integridade, registrar revisão, data, tamanho, retenção e último sucesso. Definir metas de tempo de recuperação e perda máxima tolerada antes do lançamento.
- Restaurar em ambiente isolado sem saída para redes sociais, cobrança, e-mail ou IA. Usar revisão e chaves compatíveis. Validar contagens, mídia por amostragem, login, permissões, abertura de projetos e recuperação de credenciais sem exibição.
- Reaplicar exclusões posteriores, reconciliar pagamentos e envios com registros externos antes de reativar. Não disparar tarefas atrasadas em massa. Cronometrar e registrar diferenças, falhas e plano de correção. Repetir após mudanças relevantes.

## Administração e privacidade

Separar operadores e registrar concessões, cupons e impersonação com justificativa e expiração. Medir assinaturas ativas, receita recebida, estornos e atrasos separadamente. Validar trilha de consentimento por finalidade e versão. Mapear dados, fornecedores, bases de tratamento e retenção com revisão especializada. Na exclusão verificar autoridade, interromper jobs, revogar conexões, remover dados elegíveis e documentar exceções e expiração de backups. Testar exportação e direito de exclusão em organização sintética.
