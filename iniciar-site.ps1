# Barbearia Prime - Iniciar Dev Server
$projectPath = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host ""
Write-Host "  ============================================" -ForegroundColor Cyan
Write-Host "    Barbearia Prime - Iniciando..." -ForegroundColor Cyan
Write-Host "  ============================================" -ForegroundColor Cyan
Write-Host ""

# Verifica Node.js
$nodeCheck = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCheck) {
    Write-Host "  ERRO: Node.js nao encontrado!" -ForegroundColor Red
    Write-Host "  Instale em: https://nodejs.org" -ForegroundColor Yellow
    Read-Host "Pressione Enter para fechar"
    exit 1
}

$nodeVersion = node -v
Write-Host "  Node.js encontrado: $nodeVersion" -ForegroundColor Green
Write-Host ""
Write-Host "  Abrindo 2 janelas:" -ForegroundColor White
Write-Host "    [1] Convex (banco de dados)" -ForegroundColor Yellow
Write-Host "    [2] Next.js (site - http://localhost:3000)" -ForegroundColor Cyan
Write-Host ""

# Janela 1: Convex
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$projectPath'; Write-Host 'Convex - Banco de Dados' -ForegroundColor Yellow; npx convex dev"

# Aguarda Convex iniciar
Write-Host "  Aguardando Convex iniciar (4s)..." -ForegroundColor Gray
Start-Sleep -Seconds 4

# Janela 2: Next.js (nesta mesma janela)
Write-Host "  Iniciando Next.js..." -ForegroundColor Cyan
Write-Host "  Acesse: http://localhost:3000" -ForegroundColor Green
Write-Host "  Para parar: Ctrl+C" -ForegroundColor Gray
Write-Host ""

Set-Location $projectPath
npx next dev

Write-Host ""
Write-Host "  Next.js encerrado." -ForegroundColor Yellow
Read-Host "Pressione Enter para fechar"
