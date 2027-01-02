# Organicat • operação de deploy

## Publicação

O fluxo `.github/workflows/deploy.yml` roda na `main`. A cada cinco minutos, com até 30 segundos de variação, a VPS procura a última execução bem-sucedida somente se ela também for a mais recente e coincidir com a ponta da branch. A imagem precisa ter o rótulo da mesma revisão. A VPS mantém o aplicativo anterior se o GitHub falhar, se houver pouco espaço ou se o esquema ou os arquivos de migração divergirem. Nesse último caso, revisar a compatibilidade e programar a migração separadamente.

## Alternativa pelo Kiri

Na raiz do projeto, com o Kiri ligado e PowerShell 7.3 ou mais recente, passe o destino SSH, o arquivo da chave privada e o arquivo das chaves de host já verificadas. O script usa apenas o commit publicado em `origin/main`. Alterações locais ficam fora da imagem. O construtor `organicat-cache` tem limite de 48 GiB e mantém 24 GiB livres na máquina virtual. O primeiro build cria o cache.

```powershell
./tools/deploy/organicat/kiri.ps1 -Server $destino -KeyFile $chave -KnownHosts $hosts
```

Sem parâmetros extras, a imagem é compilada, transferida, conferida e executada contra uma cópia restaurada em rede isolada. Acrescente `-Deploy` para atualizar a produção após essa validação. O ensaio requer um backup recente, espaço para o banco restaurado e memória para uma segunda instância. Não execute em horário de pico.

## Operação na VPS

- `sudo organicat-release monitor` confere disco, memória, contêineres, API e login.
- `sudo organicat-release verify` aguarda o estado saudável do Docker e três respostas HTTP positivas consecutivas em cada rota.
- `sudo organicat-release backup` cria um backup com somas de verificação no volume separado. A rotina diária roda às 06h20 UTC.
- `sudo organicat-release drill` simula uma falha e a recuperação em uma rede isolada.
- `sudo organicat-release local <sha>` aplica uma imagem que já passou no ensaio do Kiri.
- `sudo organicat-release rollback` volta à imagem anterior e pausa atualizações automáticas. Confirme a recuperação antes de remover o marcador `/var/lib/organicat-release/paused`.
- `sudo journalctl -u 'organicat@*' --since today` mostra as últimas tentativas. Inspecione o marcador `attempt` se a versão falhou. A automação não repete sozinha a mesma versão reprovada.
- Em caso de queda de SSH, consulte `sudo journalctl -u 'oc-drill-*' -u 'oc-promote-*' --since today` antes de tentar novamente. O ensaio e a troca são executados pelo systemd e podem continuar na VPS.

O deploy recria apenas o contêiner da aplicação. Pode haver indisponibilidade durante a inicialização. Cada troca exige três verificações consecutivas de saúde. O rollback troca o aplicativo sem restaurar dados por cima de gravações novas. Preserve os volumes do PostgreSQL, Redis e arquivos. Nunca use `down -v` no projeto de produção.

O backup fica em `/srv/organicat-backups` e inclui PostgreSQL, uma cópia RDB, uploads, configurações e material do proxy. Ele contém segredos e deve ficar privado. A cópia no segundo disco não substitui uma cópia externa. O monitor registra avisos no journal. Acompanhe o espaço disponível e faça retenção supervisionada. A rotina não apaga backups antigos.

O programa instalado no servidor é `/usr/local/sbin/organicat-release`. Mudanças em `tools/deploy/organicat/release.sh` ou nas unidades systemd exigem revisão e instalação no servidor. A imagem nunca substitui scripts administrativos.
