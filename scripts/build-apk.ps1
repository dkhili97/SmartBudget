# Builds the signed release APK locally (same signing key as CI when the
# SB_KEYSTORE_* variables are set; otherwise the local Android debug keystore).
# Output: release\SmartBudget-v<version>.apk
#
# Optional: -Install   installs it on a phone connected with USB debugging (adb)
#           -Publish   creates the GitHub Release with gh (fallback if CI is not set up)
param([switch] $Install, [switch] $Publish)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
Write-Host "Building SmartBudget $version" -ForegroundColor Green

npm run build
if ($LASTEXITCODE -ne 0) { throw 'Web build failed' }
npx cap sync android
if ($LASTEXITCODE -ne 0) { throw 'cap sync failed' }

Push-Location android
try {
  .\gradlew.bat assembleRelease --no-daemon
  if ($LASTEXITCODE -ne 0) { throw 'Gradle build failed' }
} finally { Pop-Location }

New-Item -ItemType Directory -Force release | Out-Null
$out = "release\SmartBudget-v$version.apk"
Copy-Item android\app\build\outputs\apk\release\app-release.apk $out -Force
Write-Host "APK: $((Resolve-Path $out).Path)" -ForegroundColor Green

if ($Install) {
  adb install -r $out
}

if ($Publish) {
  if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'GitHub CLI missing (winget install GitHub.cli)' }
  node scripts/release-notes.mjs $version | Out-File -Encoding utf8 release\notes.md
  gh release create "v$version" $out --title "SmartBudget $version" --notes-file release\notes.md
}
