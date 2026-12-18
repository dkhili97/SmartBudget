# One-time setup of the GitHub repository used for auto-updates.
#   - initializes git (branch main) and the remote https://github.com/<repo>
#   - stores the APK signing key as GitHub Actions secrets (requires GitHub CLI, logged in)
#   - pushes the code: the first Release is built automatically
#
# The signing key is the Android debug keystore of this PC, i.e. the key that signed
# the APK already installed on the phone. Using the same key lets every update install
# over the existing app without losing data.
#
# Usage: powershell -ExecutionPolicy Bypass -File scripts/setup-github.ps1 [-Repo dkhili97/SmartBudget]
param([string] $Repo = 'dkhili97/SmartBudget')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

foreach ($tool in 'git', 'gh') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool is missing. Install: winget install Git.Git ; winget install GitHub.cli  (then reopen PowerShell)"
  }
}

gh auth status 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Log in to GitHub (a browser window opens):' -ForegroundColor Yellow
  gh auth login --web --git-protocol https
}

# Repository (created public if it does not exist: the app downloads releases without a token)
gh repo view $Repo 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Creating public repository $Repo"
  gh repo create $Repo --public --description 'SmartBudget - budget personnel avec IA'
} else {
  $isPrivate = gh repo view $Repo --json isPrivate -q .isPrivate
  if ($isPrivate -eq 'true') {
    Write-Warning "$Repo is PRIVATE: installed apps cannot read its releases. Make it public in GitHub settings, or updates will not be detected."
  }
}

# Signing secrets
$ks = Join-Path $env:USERPROFILE '.android\debug.keystore'
if (-not (Test-Path $ks)) { throw "Keystore not found: $ks" }
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($ks))
gh secret set ANDROID_KEYSTORE_BASE64 --repo $Repo --body $b64
gh secret set ANDROID_KEYSTORE_PASSWORD --repo $Repo --body 'android'
gh secret set ANDROID_KEY_ALIAS --repo $Repo --body 'androiddebugkey'
gh secret set ANDROID_KEY_PASSWORD --repo $Repo --body 'android'
Write-Host 'Signing secrets saved in GitHub Actions.' -ForegroundColor Green

# Git
if (-not (Test-Path .git)) {
  git init -b main
}
$hasRemote = git remote 2>$null | Select-String -SimpleMatch 'origin'
if (-not $hasRemote) { git remote add origin "https://github.com/$Repo.git" }
# Keep any existing history on GitHub: put the local files on top of origin/main.
git fetch origin 2>$null
git rev-parse --verify -q origin/main 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) {
  git rev-parse --verify -q HEAD 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) { git reset origin/main }
}
git add -A
git commit -m 'SmartBudget v2: new engine, redesign, Gemini AI, Google Drive backup, auto-update' 2>$null
git push -u origin main
Write-Host "`nDone. Build in progress: https://github.com/$Repo/actions" -ForegroundColor Green
