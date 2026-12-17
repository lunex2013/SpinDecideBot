# Starts the tunnel + bot with pm2 and writes the new tunnel URL into ..\.env
Set-Location $PSScriptRoot

$log     = Join-Path $env:USERPROFILE '.pm2\logs\tunnel-error.log'
$envFile = (Resolve-Path (Join-Path $PSScriptRoot '..\.env')).Path

Write-Host 'Stopping old processes...'
pm2 delete all *> $null

# remember how many lines the old log has, so we only look at new lines
$skip = 0
if (Test-Path $log) { $skip = (Get-Content $log).Count }

# create tunnel.json if it is missing
$tj = Join-Path $PSScriptRoot 'tunnel.json'
if (-not (Test-Path $tj)) {
  $cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
  if (-not $cf) {
    Write-Host 'ERROR: cloudflared is not installed. Run: winget install Cloudflare.cloudflared' -ForegroundColor Red
    exit 1
  }
  @{ apps = @(@{ name = 'tunnel'; script = $cf; args = 'tunnel --url http://localhost:3000'; interpreter = 'none' }) } |
    ConvertTo-Json -Depth 3 | Set-Content $tj -Encoding ascii
  Write-Host 'tunnel.json created'
}

Write-Host 'Starting tunnel...'
pm2 start tunnel.json *> $null

$url = $null
for ($i = 0; $i -lt 60 -and -not $url; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Path $log) {
    $new = Get-Content $log | Select-Object -Skip $skip
    $m = $new | Select-String -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -Last 1
    if ($m) { $url = $m.Matches[0].Value }
  }
}

if (-not $url) {
  Write-Host 'ERROR: could not get the tunnel address. Check internet and run again.' -ForegroundColor Red
  exit 1
}

Write-Host "Tunnel address: $url" -ForegroundColor Green

# write WEBAPP_URL into .env (UTF-8 without BOM)
$lines = [IO.File]::ReadAllLines($envFile) -replace '^WEBAPP_URL=.*', "WEBAPP_URL=$url"
[IO.File]::WriteAllLines($envFile, $lines, (New-Object System.Text.UTF8Encoding $false))
Write-Host '.env updated'

Write-Host 'Starting bot...'
pm2 start src/index.js --name spinbot --node-args="--env-file=../.env" *> $null
pm2 save *> $null

Start-Sleep -Seconds 3
pm2 list
Write-Host ''
Write-Host 'DONE! Bot and Mini App are running. You can close this window.' -ForegroundColor Green