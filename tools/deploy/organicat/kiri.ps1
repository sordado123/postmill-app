# PowerShell 7. Exports only committed files, even in a dirty checkout.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_.-]+@[A-Za-z0-9.-]+$')][string]$Server,
  [Parameter(Mandatory)][string]$KeyFile,
  [Parameter(Mandatory)][string]$KnownHosts,
  [switch]$Deploy
)
#requires -Version 7.3
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$sshArgs = @('-o','BatchMode=yes','-o','ServerAliveInterval=10','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes',
  '-o',"UserKnownHostsFile=$KnownHosts",'-i',$KeyFile)
$rev = git rev-parse HEAD
if ($rev -notmatch '^[a-f0-9]{40}$') { throw 'Invalid commit' }
$remote = (git ls-remote origin refs/heads/main).Split()[0]
if ($remote -ne $rev) { throw 'HEAD must match origin/main' }
$builders = docker --context kiri buildx ls --format '{{.Name}}' 2>$null
if ('organicat-cache' -notin $builders) {
  docker --context kiri buildx create --name organicat-cache --driver docker-container --buildkitd-config "$PSScriptRoot/buildkitd.toml" kiri
}
docker --context kiri buildx inspect organicat-cache --bootstrap
$stage = Join-Path $env:TEMP "oc-$rev"
$tar = "$stage.tar"
$bundle = "$stage.oci"
$start = Get-Date
git -c core.autocrlf=false archive -o $tar HEAD
# Buildx stdin must be binary-safe on Windows.
$cmd = 'docker --context kiri buildx build --builder organicat-cache --progress plain --platform linux/amd64 --provenance=false --label org.opencontainers.image.revision={0} --build-arg NEXT_PUBLIC_VERSION=sha-{0} -t organicat-ci:sha-{0} --output "type=oci,dest={1}" - < "{2}"' -f $rev,$bundle,$tar
cmd.exe /d /c $cmd
if ($LASTEXITCODE) { throw 'Image build failed' }
$built = Get-Date
Write-Output "Build seconds: $(($built-$start).TotalSeconds)"
$hash = (Get-FileHash -LiteralPath $bundle -Algorithm SHA256).Hash.ToLowerInvariant()
$dest = "oc-safety/$rev-$hash.oci"
ssh @sshArgs $Server 'umask 077; mkdir -p oc-safety; test $(df -Pm / | tail -1 | tr -s " " | cut -d " " -f4) -gt 7168'
# SFTP resumes a partial archive. Import remains conditional on the full hash.
try {
  $PSNativeCommandUseErrorActionPreference = $false
  for ($attempt=1; $attempt -le 4; $attempt++) {
    if ($attempt -eq 4) { $operation = 'put' } else { $operation = 'reput' }
    "$operation `"$($bundle.Replace('\','/'))`" $dest" | sftp -b - @sshArgs $Server
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 3
  }
  if ($LASTEXITCODE) { throw 'Transfer failed' }
} finally {
  $PSNativeCommandUseErrorActionPreference = $true
}
ssh @sshArgs $Server "set -e; echo '$hash  $dest' | sha256sum -c -; docker load -i $dest; docker image inspect organicat-ci:sha-$rev --format '{{.Size}}'; rm -- $dest"
Write-Output "Transfer and import seconds: $(((Get-Date)-$built).TotalSeconds)"
ssh @sshArgs $Server "sudo systemd-run --wait --collect --unit=oc-drill-$rev /usr/local/sbin/organicat-release drill $rev"
if ($Deploy) {
  if ((git ls-remote origin refs/heads/main).Split()[0] -ne $rev) { throw 'Stale build' }
  ssh @sshArgs $Server "sudo systemd-run --wait --collect --unit=oc-promote-$rev /usr/local/sbin/organicat-release local $rev"
}
Write-Output "Total seconds: $(((Get-Date)-$start).TotalSeconds)"
