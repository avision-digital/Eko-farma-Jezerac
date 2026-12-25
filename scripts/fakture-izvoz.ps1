# Izvoz faktura iz Access programa "Fakture.mdb" u JSON, za scripts\fakture-uvoz.js.
# Bazu otvara samo za čitanje i ne pokreće ništa iz nje. JSON sadrži lične podatke kupaca:
# čuvati ga van repozitorija i obrisati poslije uvoza.
#
#   powershell -File scripts\fakture-izvoz.ps1 -Baza "C:\...\Fakture.mdb" -Izlaz "C:\...\fakture-access.json"
param(
  [Parameter(Mandatory = $true)][string]$Baza,
  [Parameter(Mandatory = $true)][string]$Izlaz
)
$ErrorActionPreference = 'Stop'
$c = New-Object System.Data.OleDb.OleDbConnection "Provider=Microsoft.ACE.OLEDB.16.0;Data Source=$Baza;Mode=Read"
$c.Open()
$sve = [ordered]@{}
foreach ($n in 'config', 'dok', 'stv') {
  $k = $c.CreateCommand(); $k.CommandText = "SELECT * FROM [$n]"; $r = $k.ExecuteReader()
  $redovi = New-Object System.Collections.ArrayList
  while ($r.Read()) {
    $o = [ordered]@{}
    for ($i = 0; $i -lt $r.FieldCount; $i++) {
      $v = $r.GetValue($i)
      $o[$r.GetName($i)] = if ($v -is [DBNull]) { $null } elseif ($v -is [datetime]) { $v.ToString('yyyy-MM-dd') } elseif ($v -is [decimal] -or $v -is [single]) { [double]$v } else { $v }
    }
    [void]$redovi.Add($o)
  }
  $r.Close(); $sve[$n] = $redovi
}
$c.Close()
[IO.File]::WriteAllText($Izlaz, (ConvertTo-Json $sve -Depth 5 -Compress), (New-Object Text.UTF8Encoding $false))
"$($sve['dok'].Count) faktura, $($sve['stv'].Count) stavki -> $Izlaz"
