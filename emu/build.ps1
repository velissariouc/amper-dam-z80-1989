# Μετάφραση του Κεντρικού (τρέχουσα έκδοση 3/1989) με zmac + σύνδεση με ld80.
# Χρήση:  powershell -File build.ps1 -Tools <φάκελος με zmac\zmac.exe και ld80\ld80.exe>
param([string]$Tools = "$PSScriptRoot\tools", [string]$Lang = "el")
$ErrorActionPreference = 'Continue'
$zmac = "$Tools\zmac\zmac.exe"; $ld80 = "$Tools\ld80\ld80.exe"
python "$PSScriptRoot\m80conv.py" --lang $Lang
$b = if ($Lang -eq "el") { "$PSScriptRoot\build" } else { "$PSScriptRoot\build-$Lang" }
Push-Location $b
$modules = 'DAMC','INI','RAM','LEV','USE','CRX','CTX','MAN','PARAME','M6','P','REFRES','SCREEN','CONS'
$fail = 0
foreach ($m in $modules) {
    $out = & $zmac --rel --nmnv -m --od . --oo rel,lst "$m.MAC" 2>&1 | ForEach-Object { "$_" } | Where-Object { $_ -notmatch "will override the built-in|^\s*(WORD|BYTE)\s+MACRO|RemoteException" }
    if ($LASTEXITCODE -ne 0) { $fail++; "=== $m : ΣΦΑΛΜΑΤΑ"; $out | Select-Object -First 12 } else { "=== $m : OK" }
}
Pop-Location
if ($fail) { "$fail modules με σφάλματα"; exit 1 }

# Σύνδεση: κώδικας από 0000h (EPROM), δεδομένα από 9000h (RAM)
Push-Location $b
& $ld80 -o veria.hex -s veria.sym -m -P 0000 -D 9000 ($modules | ForEach-Object { "$_.rel" }) 2>&1 | ForEach-Object { "$_" }
if ($LASTEXITCODE -ne 0) { Pop-Location; "Η σύνδεση απέτυχε"; exit 1 }
Pop-Location
"OK: build\veria.hex, build\veria.sym"