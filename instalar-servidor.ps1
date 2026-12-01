# Instala ou atualiza o site de casamento em um servidor Windows com Cloudflare Tunnel.
# Rode pelo arquivo INSTALAR-NO-SERVIDOR.cmd (pede permissão de administrador).
# Rodar de novo atualiza os arquivos e mantém o banco de dados (data\) e as configurações (.env).

param(
  [string]$Destino = 'C:\casamento-site',
  [int]$Porta = 0
)

$ErrorActionPreference = 'Stop'
$NomeTarefa = 'Casamento - Site'
$NomeBackup = 'Casamento - Backup diario'
$Origem = Split-Path -Parent $MyInvocation.MyCommand.Path

# Nunca fechar a janela sem explicar: qualquer erro inesperado mostra a mensagem e espera o Enter.
trap {
  Write-Host ''
  Write-Host "ERRO inesperado: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "  (linha $($_.InvocationInfo.ScriptLineNumber) do instalador)"
  Write-Host "  Registro completo em: $(Join-Path $Origem 'instalador.log')"
  try { Stop-Transcript | Out-Null } catch {}
  Read-Host 'Pressione Enter para sair'
  exit 1
}

# Roda um programa externo sem que as mensagens dele (que muitos programas escrevem no canal de erro)
# derrubem o instalador. Mostra a saída e devolve o código de saída.
function Executar([string]$programa, [string[]]$argumentos, [switch]$Silencioso) {
  $anterior = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $saida = & $programa @argumentos 2>&1 | ForEach-Object { "$_" }
    $codigo = $LASTEXITCODE
  } finally { $ErrorActionPreference = $anterior }
  if (-not $Silencioso) { $saida | ForEach-Object { Write-Host "    $_" } }
  return @{ Codigo = $codigo; Saida = ($saida -join "`n") }
}

function Titulo($texto) { Write-Host ''; Write-Host "== $texto ==" -ForegroundColor Cyan }
function Ok($texto) { Write-Host "  [ok] $texto" -ForegroundColor Green }
function Aviso($texto) { Write-Host "  [!] $texto" -ForegroundColor Yellow }
function Falha($texto) { Write-Host ''; Write-Host "ERRO: $texto" -ForegroundColor Red; Read-Host 'Pressione Enter para sair'; exit 1 }

function Perguntar($texto, $padrao = '') {
  $sufixo = ''
  if ($padrao) { $sufixo = " [$padrao]" }
  $valor = Read-Host "$texto$sufixo"
  if (-not $valor) { return $padrao }
  return $valor.Trim()
}

function PerguntarSegredo($texto) {
  $seguro = Read-Host $texto -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function PerguntarSenha($texto) {
  while ($true) {
    $senha = PerguntarSegredo "$texto (minimo 12 caracteres)"
    if ($senha.Length -lt 12) { Aviso 'A senha precisa ter pelo menos 12 caracteres.'; continue }
    if ($senha -match '[\r\n]' -or ($senha.Contains("'") -and $senha.Contains('"'))) { Aviso 'Nao use aspas simples e duplas juntas na mesma senha.'; continue }
    $confirmacao = PerguntarSegredo 'Repita a senha'
    if ($senha -ne $confirmacao) { Aviso 'As senhas nao conferem.'; continue }
    return $senha
  }
}

function PerguntarEmail($texto, $padrao = '') {
  while ($true) {
    $email = Perguntar $texto $padrao
    if ($email -match '^[^\s@]+@[^\s@]+\.[^\s@]+$') { return $email.ToLower() }
    Aviso 'Informe um e-mail valido.'
  }
}

# Coloca o valor entre aspas para o Node aceitar #, $, espaços e barras em senhas.
function ValorEnv($valor) {
  if (-not $valor) { return '' }
  if ($valor.Contains("'")) { return '"' + $valor + '"' }
  return "'" + $valor + "'"
}

function LerEnv($arquivo) {
  $valores = @{}
  if (Test-Path $arquivo) {
    foreach ($linha in Get-Content $arquivo -Encoding UTF8) {
      if ($linha -match '^\s*([A-Z_]+)\s*=\s*(.*)$') { $valores[$Matches[1]] = $Matches[2].Trim().Trim("'").Trim('"') }
    }
  }
  return $valores
}

function PararSite {
  if (Get-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue
  }
  # Encerra só o laço de reinício desta instalação e o Node iniciado por ele
  # (o Agendador nem sempre encerra os processos filhos).
  $laco = Join-Path $Destino 'executar-servidor.cmd'
  $lacos = @(Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($laco) })
  $pids = @($lacos | ForEach-Object { $_.ProcessId })
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $pids -contains $_.ParentProcessId } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($id in $pids) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  # Se ainda houver um Node desta pasta ocupando a porta (por exemplo, iniciado manualmente), encerra também.
  Start-Sleep -Seconds 1
  foreach ($conexao in @(Get-NetTCPConnection -LocalPort $Porta -State Listen -ErrorAction SilentlyContinue)) {
    $processo = Get-CimInstance Win32_Process -Filter "ProcessId=$($conexao.OwningProcess)"
    if ($processo.Name -eq 'node.exe' -and $processo.CommandLine -match '--env-file=\.env server\.mjs') {
      Stop-Process -Id $processo.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
  Start-Sleep -Seconds 2
}

# ---------- Permissão de administrador ----------
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host 'Pedindo permissao de administrador...'
  $argumentos = "-NoProfile -ExecutionPolicy Bypass -File `"$($MyInvocation.MyCommand.Path)`" -Destino `"$Destino`""
  if ($Porta) { $argumentos += " -Porta $Porta" }
  Start-Process powershell.exe -Verb RunAs -ArgumentList $argumentos
  exit
}

# Desliga a "Edição Rápida" do console: um clique na janela congelaria o instalador até apertar uma tecla.
try {
  Add-Type -Namespace Console -Name Modo -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int h);
[DllImport("kernel32.dll")] public static extern bool GetConsoleMode(IntPtr h, out uint m);
[DllImport("kernel32.dll")] public static extern bool SetConsoleMode(IntPtr h, uint m);
'@
  $entrada = [Console.Modo]::GetStdHandle(-10)
  $modo = 0
  if ([Console.Modo]::GetConsoleMode($entrada, [ref]$modo)) { [void][Console.Modo]::SetConsoleMode($entrada, ($modo -band (-bnot 0x40)) -bor 0x80) }
} catch {}

# Registro de tudo o que aparece na tela (senhas e token digitados não são gravados).
try { Start-Transcript -Path (Join-Path $Origem 'instalador.log') -Force | Out-Null } catch {}

Write-Host ''
Write-Host 'Instalador do site de casamento' -ForegroundColor White
Write-Host "Pasta de instalacao: $Destino"

# ---------- Node.js ----------
Titulo 'Node.js'
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Aviso 'Node.js nao encontrado.'
  $instalar = Perguntar 'Instalar o Node.js 24 LTS agora pelo winget? (s/n)' 's'
  if ($instalar -ne 's') { Falha 'Instale o Node.js 24 LTS (https://nodejs.org) e rode o instalador de novo.' }
  Executar 'winget' @('install', '--id', 'OpenJS.NodeJS.LTS', '--exact', '--accept-source-agreements', '--accept-package-agreements') | Out-Null
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { Falha 'O Node.js foi instalado, mas nao foi encontrado. Feche esta janela e rode o instalador de novo.' }
}
$versao = (& $node.Source --version).Trim()
$maior = [int]($versao.TrimStart('v').Split('.')[0])
if ($maior -lt 24) { Falha "Este site precisa do Node.js 24 ou mais recente (encontrado $versao). Atualize em https://nodejs.org e rode de novo." }
$NodeExe = $node.Source
Ok "Node.js $versao em $NodeExe"

# ---------- Arquivos ----------
Titulo 'Arquivos do site'
$atualizacao = Test-Path (Join-Path $Destino 'server.mjs')
New-Item -ItemType Directory -Force -Path $Destino, (Join-Path $Destino 'data'), (Join-Path $Destino 'logs') | Out-Null
$envAtual = LerEnv (Join-Path $Destino '.env')
if (-not $Porta) {
  if ($envAtual['PORT']) { $Porta = [int]$envAtual['PORT'] } else { $Porta = 8788 }
}
if ($atualizacao) {
  Write-Host '  Instalacao existente encontrada: atualizando (banco e configuracoes sao mantidos).'
  PararSite
  if (Test-Path (Join-Path $Destino 'data\casamento.sqlite')) {
    $copia = Join-Path $Destino ('data\antes-da-atualizacao-' + (Get-Date -Format 'yyyy-MM-dd-HHmm'))
    New-Item -ItemType Directory -Force -Path $copia | Out-Null
    Copy-Item (Join-Path $Destino 'data\casamento.sqlite*') $copia
    Ok "Copia do banco guardada em $copia"
  }
}
$arquivos = 'server.mjs', 'database.mjs', 'payments.mjs', 'backup.mjs', 'app.js', 'style.css', 'index.html', 'qrcode.mjs', 'package.json', 'README.md', '.env.example',
  'gerenciar-site.ps1', 'PARAR-SITE.cmd', 'INICIAR-SITE.cmd', 'STATUS-SITE.cmd', 'REMOVER-TUDO.cmd'
foreach ($arquivo in $arquivos) {
  $de = Join-Path $Origem $arquivo
  if (-not (Test-Path $de)) { Falha "Arquivo ausente no pacote: $arquivo. Extraia o ZIP inteiro antes de instalar." }
  Copy-Item $de (Join-Path $Destino $arquivo) -Force
}
New-Item -ItemType Directory -Force -Path (Join-Path $Destino 'seed') | Out-Null
Copy-Item (Join-Path $Origem 'seed\*') (Join-Path $Destino 'seed') -Force
Ok 'Arquivos copiados.'

# ---------- Configuração (.env) ----------
Titulo 'Configuracao'
$arquivoEnv = Join-Path $Destino '.env'
$existia = Test-Path $arquivoEnv
$cfg = LerEnv $arquivoEnv
$mudou = -not $existia
$emailValido = '^[^\s@]+@[^\s@]+\.[^\s@]+$'
if ($existia) { Write-Host "  Encontrei um .env em $arquivoEnv. Vou conferir se ele tem tudo o que o site precisa." }
Write-Host '  As senhas e a chave ficam somente neste servidor.'

# Endereço público (obrigatório, com HTTPS)
if ($cfg['BASE_URL'] -notmatch '^https://[a-z0-9.-]+\.[a-z]{2,}/?$') {
  if ($existia) { Aviso 'Falta o endereco do site (BASE_URL).' }
  do {
    $dominio = Perguntar 'Endereco do site, sem https://' 'casamento.seu-dominio.com.br'
    $dominio = ($dominio -replace '^https?://', '' -replace '/.*$', '').ToLower()
  } while ($dominio -notmatch '^[a-z0-9.-]+\.[a-z]{2,}$')
  $cfg['BASE_URL'] = "https://$dominio"
  $mudou = $true
}

# Conta administrativa (obrigatória)
if ($cfg['ADMIN_EMAIL'] -notmatch $emailValido) {
  if ($existia) { Aviso 'Falta o e-mail da administracao (ADMIN_EMAIL).' }
  $cfg['ADMIN_EMAIL'] = PerguntarEmail 'E-mail da administracao (o seu)'
  $mudou = $true
}
if (-not $cfg['ADMIN_PASSWORD'] -or $cfg['ADMIN_PASSWORD'].Length -lt 12) {
  if ($existia) { Aviso 'Falta a senha da administracao (ADMIN_PASSWORD) ou ela tem menos de 12 caracteres.' }
  $cfg['ADMIN_PASSWORD'] = PerguntarSenha 'Senha da administracao'
  $mudou = $true
}

# Conta dos noivos (opcional; só pergunta em instalação nova)
if (-not $existia) {
  Write-Host ''
  Write-Host '  Conta dos noivos (pode deixar em branco e criar depois pelo painel de administracao).'
  $noivosEmail = Perguntar 'E-mail dos noivos'
  if ($noivosEmail) {
    while ($noivosEmail -notmatch $emailValido -or $noivosEmail.ToLower() -eq $cfg['ADMIN_EMAIL'].ToLower()) {
      Aviso 'Informe um e-mail valido e diferente do e-mail da administracao.'
      $noivosEmail = Perguntar 'E-mail dos noivos'
    }
    $cfg['BRIDE_EMAIL'] = $noivosEmail.ToLower()
    $cfg['BRIDE_PASSWORD'] = PerguntarSenha 'Senha dos noivos'
  }
}

# InfinitePay (opcional). Aproveita valores já existentes, inclusive do .env da prévia antiga.
if (-not $cfg['INFINITEPAY_HANDLE']) {
  Write-Host ''
  Write-Host '  InfinitePay (pode deixar em branco e configurar depois).'
  $tag = (Perguntar 'InfiniteTag da conta que recebe, sem o $') -replace '^\$', ''
  if ($tag) {
    $cfg['INFINITEPAY_HANDLE'] = $tag
    if (-not $cfg['INFINITEPAY_API_KEY']) { $cfg['INFINITEPAY_API_KEY'] = PerguntarSegredo 'Chave da API InfinitePay (inchk_..., opcional; Enter para pular)' }
    $mudou = $true
  }
} else {
  Ok "InfinitePay: InfiniteTag $($cfg['INFINITEPAY_HANDLE'])$(if ($cfg['INFINITEPAY_API_KEY']) { ' com chave da API' } else { ' sem chave da API' })."
}

# Valores fixos do servidor atrás do Cloudflare Tunnel
foreach ($par in @(@('HOST', '127.0.0.1'), @('PORT', "$Porta"), @('TRUST_PROXY', 'cloudflare'), @('INFINITEPAY_LOCAL_TEST', '0'))) {
  if ($cfg[$par[0]] -ne $par[1]) { $cfg[$par[0]] = $par[1]; $mudou = $true }
}
if ($cfg.ContainsKey('RR_ENABLE_INFINITEPAY_LIVE')) { $cfg.Remove('RR_ENABLE_INFINITEPAY_LIVE'); $mudou = $true }

if ($mudou) {
  if ($existia) { Copy-Item $arquivoEnv ($arquivoEnv + '.anterior-' + (Get-Date -Format 'yyyyMMddHHmm')) -Force }
  $segredos = 'ADMIN_PASSWORD', 'BRIDE_PASSWORD', 'INFINITEPAY_API_KEY'
  $ordem = 'HOST', 'PORT', 'BASE_URL', 'TRUST_PROXY', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'BRIDE_EMAIL', 'BRIDE_PASSWORD',
    'INFINITEPAY_HANDLE', 'INFINITEPAY_API_KEY', 'INFINITEPAY_LOCAL_TEST'
  $linhas = @('# Gerado pelo instalador em ' + (Get-Date -Format 'dd/MM/yyyy HH:mm'))
  foreach ($chaveEnv in ($ordem + @($cfg.Keys | Where-Object { $ordem -notcontains $_ } | Sort-Object))) {
    $valor = [string]$cfg[$chaveEnv]
    if ($segredos -contains $chaveEnv) { $valor = ValorEnv $valor }
    $linhas += "$chaveEnv=$valor"
  }
  [IO.File]::WriteAllText($arquivoEnv, ($linhas -join "`r`n") + "`r`n", (New-Object Text.UTF8Encoding($false)))
  Ok "Configuracao salva em $arquivoEnv"
} else {
  Ok "A configuracao existente esta completa."
}
# Somente administradores e o sistema podem ler o .env (contém senhas e a chave).
icacls $arquivoEnv /inheritance:r /grant:r '*S-1-5-32-544:F' '*S-1-5-18:F' | Out-Null
$dominio = ($cfg['BASE_URL'] -replace '^https?://', '').TrimEnd('/')
$cfg = $null

# ---------- Teste rápido ----------
Titulo 'Verificacao'
Push-Location $Destino
try {
  $verificacao = Executar $NodeExe @('--check', 'server.mjs') -Silencioso
  if ($verificacao.Codigo -ne 0) { Falha "Falha ao verificar o codigo: $($verificacao.Saida)" }
} finally { Pop-Location }
$ocupada = Get-NetTCPConnection -LocalPort $Porta -State Listen -ErrorAction SilentlyContinue
if ($ocupada) {
  $dono = (Get-Process -Id $ocupada[0].OwningProcess -ErrorAction SilentlyContinue).ProcessName
  Falha "A porta $Porta ja esta em uso por '$dono'. Rode de novo informando outra porta: INSTALAR-NO-SERVIDOR.cmd -Porta 8790"
}
Ok "Porta $Porta livre."

# ---------- Serviço (inicia com o Windows e se reinicia se cair) ----------
Titulo 'Servico'
$executar = Join-Path $Destino 'executar-servidor.cmd'
$script = @"
@echo off
rem Mantem o site no ar: se o processo parar, reinicia em 5 segundos.
cd /d "$Destino"
if not exist logs mkdir logs
:inicio
echo [%date% %time%] Iniciando o site >> logs\servidor.log
"$NodeExe" --env-file=.env server.mjs >> logs\servidor.log 2>&1
echo [%date% %time%] O site parou (codigo %errorlevel%). Reiniciando em 5 segundos. >> logs\servidor.log
ping -n 6 127.0.0.1 >nul
goto inicio
"@
[IO.File]::WriteAllText($executar, $script, (New-Object Text.UTF8Encoding($false)))

$backup = Join-Path $Destino 'executar-backup.cmd'
[IO.File]::WriteAllText($backup, "@echo off`r`ncd /d `"$Destino`"`r`n`"$NodeExe`" --env-file=.env backup.mjs >> logs\backup.log 2>&1`r`n", (New-Object Text.UTF8Encoding($false)))

$usuario = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$acao = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/d /c `"$executar`"" -WorkingDirectory $Destino
Register-ScheduledTask -TaskName $NomeTarefa -Action $acao -Trigger (New-ScheduledTaskTrigger -AtStartup) -Principal $usuario -Settings $ajustes `
  -Description 'Site de casamento (Node.js). Inicia com o Windows.' -Force | Out-Null

$acaoBackup = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/d /c `"$backup`"" -WorkingDirectory $Destino
$ajustesBackup = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName $NomeBackup -Action $acaoBackup -Trigger (New-ScheduledTaskTrigger -Daily -At '03:00') -Principal $usuario `
  -Settings $ajustesBackup -Description 'Backup diario do banco do site de casamento (mantem 30 copias).' -Force | Out-Null

Start-ScheduledTask -TaskName $NomeTarefa
Ok 'Tarefas criadas: o site inicia com o Windows e o backup roda todo dia as 03:00.'

# ---------- Confere se o site respondeu ----------
$log = Join-Path $Destino 'logs\servidor.log'
$inicioLog = 0
if (Test-Path $log) { $inicioLog = (Get-Item $log).Length }
Write-Host -NoNewline '  Aguardando o site responder '
$respondeu = $false
$parou = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  Write-Host -NoNewline '.'
  try {
    # Sem proxy e com tempo limite curto: em alguns servidores o proxy do sistema segura a conexão local.
    $pedido = [Net.HttpWebRequest]::Create("http://127.0.0.1:$Porta/api/state")
    $pedido.Proxy = $null
    $pedido.Timeout = 3000
    $resposta = $pedido.GetResponse()
    $codigo = [int]$resposta.StatusCode
    $resposta.Close()
    if ($codigo -eq 200) { $respondeu = $true; break }
  } catch {}
  # Se o processo já caiu (o laço registra "O site parou"), não adianta esperar mais.
  if ((Test-Path $log) -and (Get-Item $log).Length -gt $inicioLog) {
    $novo = [IO.File]::ReadAllText($log).Substring([int]$inicioLog)
    if ($novo -match 'O site parou') { $parou = $true; break }
  }
}
Write-Host ''
if (-not $respondeu) {
  Write-Host ''
  Write-Host '  Ultimas mensagens do site:' -ForegroundColor White
  if (Test-Path $log) { Get-Content $log -Tail 25 -Encoding UTF8 | ForEach-Object { Write-Host "    $_" } } else { Write-Host '    (arquivo de log ainda nao existe)' }
  $estado = Get-ScheduledTask -TaskName $NomeTarefa | Get-ScheduledTaskInfo
  Write-Host "  Tarefa: ultima execucao $($estado.LastRunTime), resultado $($estado.LastTaskResult)"
  if ($parou) { Falha "O site iniciou e parou. A causa esta nas mensagens acima (arquivo $log)." }
  Falha "O site nao respondeu em http://127.0.0.1:$Porta em 30 segundos. Mande as mensagens acima para o suporte (arquivo $log)."
}
Ok "Site respondendo em http://127.0.0.1:$Porta"
$processoBackup = Start-Process cmd.exe -ArgumentList "/d /c `"$backup`"" -WindowStyle Hidden -PassThru
if ($processoBackup.WaitForExit(120000)) { Ok 'Primeiro backup criado em data\backups.' } else { Aviso 'O primeiro backup demorou demais; ele roda de novo todo dia as 03:00.' }

# ---------- Cloudflare Tunnel ----------
Titulo 'Cloudflare Tunnel'
$servico = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'cloudflared*' -or $_.PathName -match 'cloudflared' } | Select-Object -First 1
$servicoLocal = "http://localhost:$Porta"
if ($servico -and $servico.State -ne 'Running') {
  Aviso "O servico do tunel '$($servico.Name)' existe, mas esta parado. Tentando ligar..."
  try { Start-Service -Name $servico.Name -ErrorAction Stop; Start-Sleep -Seconds 4 } catch {}
  $servico = Get-CimInstance Win32_Service -Filter "Name='$($servico.Name)'"
  if ($servico.State -ne 'Running') {
    Aviso 'Nao ligou (provavelmente de uma tentativa anterior). Vamos instalar de novo com o token.'
    $servico = $null
  } else { Ok 'Tunel ligado.' }
}
if (-not $servico) {
  Aviso 'O tunel da Cloudflare (cloudflared) nao esta instalado neste computador.'
  Write-Host '  Para ligar, pegue o token do tunel no painel da Cloudflare:'
  Write-Host '   1. Abra https://one.dash.cloudflare.com > Networks > Tunnels.'
  Write-Host '   2. Clique no seu tunel > Configure (ou crie um com "Create a tunnel" > Cloudflared).'
  Write-Host '   3. Em "Install and run a connector", escolha Windows e copie o comando mostrado.'
  Write-Host '      Pode colar o comando inteiro aqui: eu separo o token (o trecho que comeca com eyJ).'
  $colado = PerguntarSegredo 'Cole o comando ou o token (Enter para pular)'
  $token = [regex]::Match([string]$colado, 'eyJ[A-Za-z0-9_\-=]{40,}').Value
  if (-not $colado) {
    Aviso 'Tunel nao instalado. Rode este instalador de novo quando tiver o token.'
  } elseif (-not $token) {
    Aviso 'Nao encontrei um token valido no que foi colado (ele comeca com eyJ). Rode o instalador de novo.'
  } else {
    $exe = Get-Command cloudflared -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
    if (-not $exe) {
      foreach ($candidato in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
        if (Test-Path $candidato) { $exe = $candidato; break }
      }
    }
    if (-not $exe) {
      Write-Host '  Instalando o cloudflared pelo winget...'
      Executar 'winget' @('install', '--id', 'Cloudflare.cloudflared', '--exact', '--accept-source-agreements', '--accept-package-agreements') | Out-Null
      foreach ($candidato in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
        if (Test-Path $candidato) { $exe = $candidato; break }
      }
    }
    if (-not $exe) {
      Aviso 'Nao consegui instalar o cloudflared. Baixe o instalador .msi em https://github.com/cloudflare/cloudflared/releases e rode este instalador de novo.'
    } else {
      # Se ficou um serviço de uma tentativa anterior, remove antes de instalar com o token novo.
      if (Get-Service -Name cloudflared -ErrorAction SilentlyContinue) {
        Write-Host '  Removendo servico do tunel de uma tentativa anterior...'
        Executar $exe @('service', 'uninstall') -Silencioso | Out-Null
        Start-Sleep -Seconds 2
      }
      Write-Host '  Instalando o servico do tunel...'
      $instalacaoTunel = Executar $exe @('service', 'install', $token) -Silencioso
      if ($instalacaoTunel.Codigo -ne 0) { Aviso ('O cloudflared respondeu: ' + ($instalacaoTunel.Saida -replace 'eyJ[A-Za-z0-9_\-=]+', '***')) }
      Start-Sleep -Seconds 3
      $servico = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'cloudflared*' } | Select-Object -First 1
      if ($servico -and $servico.State -ne 'Running') { Start-Service -Name $servico.Name -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3 }
      $servico = Get-CimInstance Win32_Service | Where-Object { $_.Name -like 'cloudflared*' } | Select-Object -First 1
      if ($servico -and $servico.State -eq 'Running') {
        Set-Service -Name $servico.Name -StartupType Automatic
        Ok 'Tunel instalado como servico do Windows e conectado (liga sozinho com o computador).'
      } else {
        Aviso 'O servico do tunel foi criado, mas nao esta rodando. Confira o token e veja o Visualizador de Eventos.'
      }
    }
  }
  $token = $null; $colado = $null
  Write-Host ''
  Write-Host '  Depois, crie a rota do site no painel (uma unica vez):' -ForegroundColor White
  Write-Host '   1. https://one.dash.cloudflare.com > Networks > Tunnels > seu tunel > Configure > aba Public Hostname > Add a public hostname.'
  Write-Host "   2. Subdomain: $($dominio.Split('.')[0])   Domain: $(($dominio.Split('.') | Select-Object -Skip 1) -join '.')"
  Write-Host "   3. Service: Type HTTP   URL: localhost:$Porta"
  Write-Host '   4. Salve. O registro DNS e o HTTPS sao criados automaticamente.'
} elseif ($servico.PathName -match '--token|run\s+--token|tunnel\s+run\s+\S{40,}') {
  Ok "Tunel '$($servico.Name)' gerenciado pelo painel da Cloudflare (estado: $($servico.State))."
  Write-Host ''
  Write-Host '  Crie a rota no painel (uma unica vez):' -ForegroundColor White
  Write-Host '   1. Abra https://one.dash.cloudflare.com > Networks > Tunnels.'
  Write-Host '   2. Clique no seu tunel > Edit (ou Configure) > aba Public Hostname > Add a public hostname.'
  Write-Host "   3. Hostname: $dominio"
  Write-Host "   4. Service: Type HTTP   URL: localhost:$Porta"
  Write-Host '   5. Salve. O registro DNS e o HTTPS sao criados automaticamente.'
} else {
  $config = $null
  if ($servico.PathName -match '--config\s+"?([^"]+\.ya?ml)"?') { $config = $Matches[1] }
  if (-not $config) {
    foreach ($candidato in @("$env:WINDIR\System32\config\systemprofile\.cloudflared\config.yml", "$env:USERPROFILE\.cloudflared\config.yml", "$env:ProgramData\cloudflared\config.yml")) {
      if (Test-Path $candidato) { $config = $candidato; break }
    }
  }
  if (-not $config) {
    Aviso "Servico '$($servico.Name)' encontrado, mas o arquivo config.yml nao foi localizado."
    Write-Host "  Linha do servico: $($servico.PathName)"
    Write-Host "  Adicione no ingress do config.yml: - hostname: $dominio / service: $servicoLocal"
  } else {
    Ok "Tunel configurado por arquivo: $config"
    $conteudo = Get-Content $config -Raw
    if ($conteudo -match [Regex]::Escape("hostname: $dominio")) {
      Ok "A rota para $dominio ja existe no config.yml."
    } elseif ($conteudo -match '(?m)^([ \t]*)-[ \t]*service:[ \t]*http_status:404') {
      $recuo = $Matches[1]
      $novo = $conteudo -replace '(?m)^([ \t]*-[ \t]*service:[ \t]*http_status:404)', ("$recuo- hostname: $dominio`r`n$recuo  service: $servicoLocal`r`n" + '$1')
      Write-Host ''
      Write-Host "  Vou adicionar esta rota antes da regra final do config.yml:" -ForegroundColor White
      Write-Host "    - hostname: $dominio"
      Write-Host "      service: $servicoLocal"
      $resposta = Perguntar 'Adicionar e reiniciar o tunel agora? (s/n)' 's'
      if ($resposta -eq 's') {
        Copy-Item $config ($config + '.backup-' + (Get-Date -Format 'yyyyMMddHHmm'))
        [IO.File]::WriteAllText($config, $novo, (New-Object Text.UTF8Encoding($false)))
        Restart-Service -Name $servico.Name
        Ok 'Rota adicionada e tunel reiniciado (copia do arquivo anterior guardada ao lado).'
        $nomeTunel = ''
        if ($conteudo -match '(?m)^\s*tunnel:\s*(\S+)') { $nomeTunel = $Matches[1] }
        Write-Host ''
        Write-Host '  Falta o registro DNS. Rode uma vez (precisa do login feito com "cloudflared tunnel login"):' -ForegroundColor White
        Write-Host "    cloudflared tunnel route dns $nomeTunel $dominio"
        Write-Host "  Ou, no painel da Cloudflare (DNS), crie um CNAME '$dominio' apontando para $nomeTunel.cfargotunnel.com (com proxy ligado)."
      }
    } else {
      Aviso 'Nao encontrei a regra final "- service: http_status:404" no config.yml.'
      Write-Host "  Adicione manualmente no ingress: - hostname: $dominio / service: $servicoLocal"
    }
  }
}

# ---------- Resumo ----------
Titulo 'Pronto'
Write-Host "  Site:                 https://$dominio"
Write-Host "  Painel dos noivos:    https://$dominio/?area=noivos"
Write-Host "  Administracao:        https://$dominio/?area=admin"
Write-Host "  Pasta:                $Destino  (banco em data\, backups em data\backups\, registros em logs\)"
Write-Host ''
Write-Host '  Importante na Cloudflare: se "Bot Fight Mode" ou "Under Attack" estiverem ligados, crie uma regra' -ForegroundColor Yellow
Write-Host '  de seguranca (WAF > Custom rules > Skip) para o caminho /api/infinitepay, senao a InfinitePay' -ForegroundColor Yellow
Write-Host '  nao consegue avisar os pagamentos (o retorno pelo navegador continua funcionando).' -ForegroundColor Yellow
Write-Host ''
Write-Host "  Controle do site (na pasta $Destino):" -ForegroundColor White
Write-Host '    PARAR-SITE.cmd     para o site (e, se quiser, o tunel)'
Write-Host '    INICIAR-SITE.cmd   liga de novo'
Write-Host '    STATUS-SITE.cmd    mostra se esta no ar, o tunel e as ultimas mensagens'
Write-Host '    REMOVER-TUDO.cmd   desinstala (pergunta antes de apagar dados)'
Write-Host ''
Write-Host '  Para atualizar o site no futuro: extraia o pacote novo e rode INSTALAR-NO-SERVIDOR.cmd de novo.'
Write-Host ''
try { Stop-Transcript | Out-Null } catch {}
Read-Host 'Pressione Enter para fechar'
