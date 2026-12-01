# Controle do site de casamento no servidor: parar, iniciar, ver o status ou remover.
# Use pelos atalhos PARAR-SITE.cmd, INICIAR-SITE.cmd, STATUS-SITE.cmd e REMOVER-TUDO.cmd.

param(
  [ValidateSet('parar', 'iniciar', 'status', 'remover')]
  [string]$Acao = 'status',
  [string]$Pasta = 'C:\casamento-site'
)

$ErrorActionPreference = 'Continue'
$NomeTarefa = 'Casamento - Site'
$NomeBackup = 'Casamento - Backup diario'

function Ok($texto) { Write-Host "  [ok] $texto" -ForegroundColor Green }
function Aviso($texto) { Write-Host "  [!] $texto" -ForegroundColor Yellow }
function Info($texto) { Write-Host "  $texto" }
function Fim { Write-Host ''; Read-Host 'Pressione Enter para fechar' | Out-Null; exit }

# Pede permissão de administrador (necessária para mexer nas tarefas e serviços do sistema).
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$($MyInvocation.MyCommand.Path)`" -Acao $Acao -Pasta `"$Pasta`""
  exit
}

function Porta {
  $arquivo = Join-Path $Pasta '.env'
  if (Test-Path $arquivo) {
    $linha = Get-Content $arquivo | Where-Object { $_ -match '^\s*PORT\s*=\s*(\d+)' } | Select-Object -First 1
    if ($linha -match '(\d+)\s*$') { return [int]$Matches[1] }
  }
  return 8788
}

function ParaSite {
  $tarefa = Get-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue
  if ($tarefa) {
    Disable-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue | Out-Null
    Stop-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue
  }
  # O laço que reinicia o site (executar-servidor.cmd) e o Node iniciado por ele.
  $lacos = @(Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine -match 'executar-servidor\.cmd' })
  $pids = @($lacos | ForEach-Object { $_.ProcessId })
  $nodes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
    ($pids -contains $_.ParentProcessId) -or ($_.CommandLine -match '--env-file=\.env server\.mjs')
  })
  foreach ($p in $nodes) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($id in $pids) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
  # Qualquer Node que ainda esteja ocupando a porta do site.
  foreach ($c in @(Get-NetTCPConnection -LocalPort (Porta) -State Listen -ErrorAction SilentlyContinue)) {
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"
    if ($p.Name -eq 'node.exe') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue; $nodes += $p }
  }
  return ($pids.Count + $nodes.Count)
}

function Status {
  $porta = Porta
  Write-Host ''
  Write-Host '== Site ==' -ForegroundColor Cyan
  $tarefa = Get-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue
  if ($tarefa) {
    $info = $tarefa | Get-ScheduledTaskInfo
    $ligada = if ($tarefa.State -eq 'Disabled') { 'DESLIGADA (nao inicia com o Windows)' } else { 'ligada (inicia com o Windows)' }
    Info "Tarefa '$NomeTarefa': $ligada, estado atual $($tarefa.State), ultima execucao $($info.LastRunTime)"
  } else { Aviso "Tarefa '$NomeTarefa' nao existe (site nao instalado)." }
  $escutando = Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction SilentlyContinue
  if ($escutando) {
    $dono = Get-CimInstance Win32_Process -Filter "ProcessId=$($escutando[0].OwningProcess)"
    Info "Porta ${porta}: em uso por $($dono.Name) (PID $($dono.ProcessId))"
  } else { Info "Porta ${porta}: livre (site parado)" }
  try {
    $pedido = [Net.HttpWebRequest]::Create("http://127.0.0.1:$porta/api/state"); $pedido.Proxy = $null; $pedido.Timeout = 4000
    $r = $pedido.GetResponse(); $codigo = [int]$r.StatusCode; $r.Close()
    Ok "O site responde em http://127.0.0.1:$porta (HTTP $codigo)"
  } catch { Aviso "O site NAO responde em http://127.0.0.1:$porta" }
  $arquivoEnv = Join-Path $Pasta '.env'
  if (Test-Path $arquivoEnv) {
    $base = Get-Content $arquivoEnv | Where-Object { $_ -match '^\s*BASE_URL\s*=' } | Select-Object -First 1
    Info "Endereco configurado: $($base -replace '^\s*BASE_URL\s*=\s*', '')"
  } else { Aviso "Arquivo de configuracao $arquivoEnv nao existe." }

  Write-Host ''
  Write-Host '== Tunel Cloudflare ==' -ForegroundColor Cyan
  $servico = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'cloudflared*' -or $_.PathName -match 'cloudflared' } | Select-Object -First 1
  if ($servico) {
    Info "Servico '$($servico.Name)': $($servico.State), inicio $($servico.StartMode)"
    if ($servico.PathName -match '--token') { Info 'Tipo: gerenciado pelo painel da Cloudflare (rotas em Public Hostname).' }
    else { Info "Comando: $($servico.PathName)" }
  } else { Aviso 'O cloudflared nao esta instalado como servico neste computador.' }

  $log = Join-Path $Pasta 'logs\servidor.log'
  Write-Host ''
  Write-Host '== Ultimas mensagens do site ==' -ForegroundColor Cyan
  if (Test-Path $log) { Get-Content $log -Tail 20 -Encoding UTF8 | ForEach-Object { Info $_ } } else { Info '(sem registros ainda)' }
}

switch ($Acao) {
  'parar' {
    Write-Host 'Parando o site...'
    $n = ParaSite
    Ok "Site parado ($n processo(s) encerrado(s)). Ele NAO inicia mais com o Windows ate usar INICIAR-SITE.cmd."
    $servico = Get-Service -Name cloudflared* -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($servico -and $servico.Status -eq 'Running') {
      $resposta = Read-Host '  Parar tambem o tunel Cloudflare? Outros sites deste PC que usam o tunel ficam fora do ar (s/n) [n]'
      if ($resposta -eq 's') { Stop-Service -Name $servico.Name -Force; Set-Service -Name $servico.Name -StartupType Manual; Ok 'Tunel parado (nao inicia mais sozinho).' }
    }
    Fim
  }
  'iniciar' {
    if (-not (Get-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue)) { Aviso 'O site nao esta instalado. Rode INSTALAR-NO-SERVIDOR.cmd.'; Fim }
    ParaSite | Out-Null
    Enable-ScheduledTask -TaskName $NomeTarefa | Out-Null
    Start-ScheduledTask -TaskName $NomeTarefa
    $servico = Get-Service -Name cloudflared* -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($servico -and $servico.Status -ne 'Running') { Set-Service -Name $servico.Name -StartupType Automatic; Start-Service -Name $servico.Name -ErrorAction SilentlyContinue; Ok 'Tunel Cloudflare ligado.' }
    Write-Host -NoNewline '  Iniciando '
    for ($i = 0; $i -lt 20; $i++) { Start-Sleep -Seconds 1; Write-Host -NoNewline '.'
      try { $p = [Net.HttpWebRequest]::Create("http://127.0.0.1:$(Porta)/api/state"); $p.Proxy = $null; $p.Timeout = 2000; $r = $p.GetResponse(); $r.Close(); break } catch {} }
    Write-Host ''
    Status
    Fim
  }
  'status' { Status; Fim }
  'remover' {
    Write-Host 'Isto remove o site deste computador: tarefas, servico do Node e (se voce quiser) os dados.' -ForegroundColor Yellow
    if ((Read-Host '  Continuar? (s/n) [n]') -ne 's') { Fim }
    ParaSite | Out-Null
    foreach ($t in $NomeTarefa, $NomeBackup) { Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue }
    Ok 'Site parado e tarefas removidas.'
    if (Test-Path $Pasta) {
      $dados = Read-Host "  Apagar tambem a pasta $Pasta com o banco, fotos e configuracoes? Nao tem volta. (digite APAGAR para confirmar)"
      if ($dados -eq 'APAGAR') {
        $copia = Join-Path ([Environment]::GetFolderPath('Desktop')) ('backup-casamento-' + (Get-Date -Format 'yyyyMMdd-HHmm'))
        if (Test-Path (Join-Path $Pasta 'data')) { Copy-Item (Join-Path $Pasta 'data') $copia -Recurse; Ok "Copia de seguranca dos dados guardada em $copia" }
        Remove-Item $Pasta -Recurse -Force
        Ok "Pasta $Pasta apagada."
      } else { Info "Pasta $Pasta mantida (o banco e o .env continuam la)." }
    }
    $servico = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'cloudflared*' } | Select-Object -First 1
    if ($servico) {
      $t = Read-Host '  Remover tambem o servico do tunel Cloudflare deste PC? (s/n) [n]'
      if ($t -eq 's') {
        $exe = ($servico.PathName -replace '^"([^"]+)".*$', '$1') -replace '^(\S+\.exe).*$', '$1'
        Stop-Service -Name $servico.Name -Force -ErrorAction SilentlyContinue
        if (Test-Path $exe) { & $exe service uninstall 2>&1 | ForEach-Object { Info "$_" } } else { sc.exe delete $servico.Name | ForEach-Object { Info "$_" } }
        Ok 'Servico do tunel removido. O tunel continua existindo no painel da Cloudflare.'
      }
    }
    Fim
  }
}
