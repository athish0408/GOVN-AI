$content = Get-Content app.js -Encoding UTF8
$newContent = @()
for ($i = 0; $i -lt $content.Count; $i++) {
    if ($i -ge 3421 -and $i -le 3433) {
        continue
    }
    $newContent += $content[$i]
}
Set-Content app.js -Value $newContent -Encoding UTF8
Write-Host "Done removing bad lines"
