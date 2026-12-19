# Izvoz tabele "troskovi" iz Access baze u JSON za uvoz u CRM (admin, CRM, Uvoz).
# Bazu otvara samo za čitanje i ne pokreće ništa iz nje. JSON sadrži lične podatke kupaca:
# čuvati ga van repozitorija i obrisati poslije uvoza.
#
#   powershell -File scripts\access-izvoz.ps1 -Baza "C:\...\financijsko farma bukovica.mdb" -Izlaz "C:\...\troskovi.json"
param(
  [Parameter(Mandatory = $true)][string]$Baza,
  [Parameter(Mandatory = $true)][string]$Izlaz
)
$ErrorActionPreference = 'Stop'
$inv = [System.Globalization.CultureInfo]::InvariantCulture
$cn = New-Object System.Data.OleDb.OleDbConnection("Provider=Microsoft.ACE.OLEDB.16.0;Data Source=$Baza;Mode=Read")
$cn.Open()
$cmd = $cn.CreateCommand()
# Bez ORDER BY: redoslijed iz baze se čuva u polju "rb", da redovi istog datuma ostanu poredani kao u Accessu.
$cmd.CommandText = 'SELECT datum, opis, uplata, isplata, bdk, dob, kol, jm, cjn, nisp, tdk, iz1, iz2, iz3, iz4, pr FROM troskovi'
$r = $cmd.ExecuteReader()

function broj($v) { if ($v -is [System.DBNull]) { return 'null' }; return ([decimal]$v).ToString($inv) }
function dbl($v) { if ($v -is [System.DBNull]) { return 'null' }; return ([double]$v).ToString('R', $inv) }
function tekst($v) { if ($v -is [System.DBNull]) { return 'null' }; return (ConvertTo-Json ([string]$v) -Compress) }

$sb = New-Object System.Text.StringBuilder
[void]$sb.Append('{"izvor":').Append((ConvertTo-Json (Split-Path $Baza -Leaf) -Compress)).Append(',"izvezeno":"').Append((Get-Date).ToString('s')).Append('","redovi":[')
$n = 0
while ($r.Read()) {
  if ($n -gt 0) { [void]$sb.Append(',') }
  $datum = if ($r['datum'] -is [System.DBNull]) { 'null' } else { '"' + ([datetime]$r['datum']).ToString('yyyy-MM-dd') + '"' }
  [void]$sb.Append('{"rb":').Append($n + 1)
  [void]$sb.Append(',"datum":').Append($datum)
  foreach ($f in 'opis', 'bdk', 'dob', 'jm', 'nisp', 'tdk', 'pr') { [void]$sb.Append(",`"$f`":").Append((tekst $r[$f])) }
  foreach ($f in 'uplata', 'isplata', 'cjn') { [void]$sb.Append(",`"$f`":").Append((broj $r[$f])) }
  foreach ($f in 'kol', 'iz1', 'iz2', 'iz3', 'iz4') { [void]$sb.Append(",`"$f`":").Append((dbl $r[$f])) }
  [void]$sb.Append('}')
  $n += 1
}
$r.Close()
$cn.Close()
[void]$sb.Append(']}')
[System.IO.File]::WriteAllText($Izlaz, $sb.ToString(), (New-Object System.Text.UTF8Encoding($false)))
"izvezeno redova: $n -> $Izlaz"
