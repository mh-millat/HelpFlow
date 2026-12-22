$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $root '.env'
$localDirectory = Join-Path $root '.local\seaweed'
$configPath = Join-Path $localDirectory 's3.json'

if (-not (Test-Path -LiteralPath $envPath)) {
  throw 'Create the local .env from .env.example before preparing attachment services.'
}

$lines = @(Get-Content -LiteralPath $envPath)
$values = @{}
foreach ($line in $lines) {
  if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
    $values[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
  }
}

$storageNames = @('S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY')
$configured = @($storageNames | Where-Object { $values.ContainsKey($_) -and $values[$_] })
if ($configured.Count -gt 0 -and $configured.Count -ne $storageNames.Count) {
  throw 'S3 settings are partially configured. Complete or remove the existing S3 settings before continuing.'
}
if ($configured.Count -eq 0) {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $accessBytes = New-Object byte[] 24
    $secretBytes = New-Object byte[] 48
    $rng.GetBytes($accessBytes)
    $rng.GetBytes($secretBytes)
  } finally {
    $rng.Dispose()
  }
  $access = [Convert]::ToBase64String($accessBytes).TrimEnd('=').Replace('+', 'A').Replace('/', 'B')
  $secret = [Convert]::ToBase64String($secretBytes).TrimEnd('=').Replace('+', 'C').Replace('/', 'D')
  $values['S3_ENDPOINT'] = 'http://127.0.0.1:8333'
  $values['S3_REGION'] = 'us-east-1'
  $values['S3_BUCKET'] = 'helpflow-local'
  $values['S3_ACCESS_KEY_ID'] = $access
  $values['S3_SECRET_ACCESS_KEY'] = $secret
  Add-Content -LiteralPath $envPath -Value @(
    '',
    '# Local-only credentials generated for the Compose attachment services.',
    "S3_ENDPOINT=$($values['S3_ENDPOINT'])",
    "S3_REGION=$($values['S3_REGION'])",
    "S3_BUCKET=$($values['S3_BUCKET'])",
    "S3_ACCESS_KEY_ID=$($values['S3_ACCESS_KEY_ID'])",
    "S3_SECRET_ACCESS_KEY=$($values['S3_SECRET_ACCESS_KEY'])"
  )
}

New-Item -ItemType Directory -Path $localDirectory -Force | Out-Null
$s3Configuration = @{
  identities = @(
    @{
      name = 'helpflow-local-api'
      credentials = @(@{ accessKey = $values['S3_ACCESS_KEY_ID']; secretKey = $values['S3_SECRET_ACCESS_KEY'] })
      actions = @('Admin', 'Read', 'Write', 'List', 'Tagging')
    }
  )
} | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($configPath, $s3Configuration, [System.Text.UTF8Encoding]::new($false))
Write-Output 'Prepared local-only SeaweedFS credentials and configuration without displaying secret values.'
