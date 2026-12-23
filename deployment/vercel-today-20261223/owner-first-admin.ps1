$ErrorActionPreference = 'Stop'
# Do not run without separate explicit approval to create the first application user.
if ((Read-Host 'Enter CREATE_FIRST_ADMIN only after explicit owner approval') -cne 'CREATE_FIRST_ADMIN') { throw 'Not approved.' }
if (Test-Path Env:GHHF_OWNER_DATABASE_URL) { throw 'Clear inherited owner connection configuration first.' }
$ownerConnection = Read-Host 'Approved Neon direct ghhf_live provisioning URL (hidden)' -AsSecureString
try {
    $env:GHHF_OWNER_DATABASE_URL = (New-Object System.Net.NetworkCredential('', $ownerConnection)).Password
    & node (Join-Path $PSScriptRoot 'owner-first-admin.mjs') --owner-approved-first-admin
    if ($LASTEXITCODE -ne 0) { throw 'First-administrator ceremony did not complete.' }
} finally {
    Remove-Item Env:GHHF_OWNER_DATABASE_URL -ErrorAction SilentlyContinue
    $ownerConnection.Dispose()
}
