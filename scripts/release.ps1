# Publishes a new version of SmartBudget.
#   1. checks tests + build
#   2. bumps the version in package.json
#   3. adds a CHANGELOG.md section (if missing) with the given notes
#   4. commits and pushes to GitHub (branch main)
# GitHub Actions then builds the signed APK and creates the Release;
# installed apps detect it at next launch and offer to install it.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts/release.ps1 -Bump patch -Notes "Fix X", "New Y"
#   powershell -ExecutionPolicy Bypass -File scripts/release.ps1 -Version 2.3.0
param(
  [ValidateSet('patch', 'minor', 'major')] [string] $Bump = 'patch',
  [string] $Version,
  [string[]] $Notes = @(),
  [switch] $NoPush
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Step($t) { Write-Host "`n==> $t" -ForegroundColor Green }

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'git is not installed (winget install Git.Git).' }
if (-not (Test-Path .git)) { throw 'Not a git repository yet: run scripts/setup-github.ps1 first.' }

Step 'Tests'
npm test
if ($LASTEXITCODE -ne 0) { throw 'Tests failed: release cancelled.' }

Step 'Type-check and build'
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed: release cancelled.' }

Step 'Version'
$pkg = Get-Content package.json -Raw | ConvertFrom-Json
$old = $pkg.version
if (-not $Version) {
  $p = $old.Split('.') | ForEach-Object { [int]$_ }
  switch ($Bump) {
    'major' { $Version = "$($p[0] + 1).0.0" }
    'minor' { $Version = "$($p[0]).$($p[1] + 1).0" }
    default { $Version = "$($p[0]).$($p[1]).$($p[2] + 1)" }
  }
}
npm version $Version --no-git-tag-version --allow-same-version | Out-Null
Write-Host "$old -> $Version"

Step 'Changelog'
$changelog = Get-Content CHANGELOG.md -Raw -Encoding UTF8
if ($changelog -notmatch "(?m)^##\s*\[?$([regex]::Escape($Version))\]?") {
  if ($Notes.Count -eq 0) { $Notes = @('Ameliorations et corrections.') }
  $date = Get-Date -Format 'yyyy-MM-dd'
  $section = "## [$Version] - $date`n`n" + (($Notes | ForEach-Object { "- $_" }) -join "`n") + "`n`n"
  $idx = $changelog.IndexOf('## ')
  if ($idx -lt 0) { $changelog = $changelog + "`n" + $section } else { $changelog = $changelog.Insert($idx, $section) }
  [IO.File]::WriteAllText((Resolve-Path CHANGELOG.md), $changelog, (New-Object Text.UTF8Encoding $false))
  Write-Host 'Section added to CHANGELOG.md'
} else {
  Write-Host 'CHANGELOG.md already has this version.'
}

Step 'Commit'
git add -A
git commit -m "release: v$Version"
if ($NoPush) { Write-Host 'Push skipped (-NoPush).'; exit 0 }

Step 'Push'
git push origin HEAD:main
Write-Host "`nv$Version pushed. GitHub Actions is building the APK:" -ForegroundColor Green
$remote = (git remote get-url origin) -replace '\.git$', ''
Write-Host "$remote/actions"
