$content = [System.IO.File]::ReadAllText("c:\Users\user\Desktop\YUDHISTRA - Copy\app.js", [System.Text.Encoding]::UTF8)

$startIndex = $content.IndexOf("'ta': {")
$endIndex = $content.IndexOf("};function applyTranslations()")

if ($startIndex -ge 0 -and $endIndex -gt $startIndex) {
    $before = $content.Substring(0, $startIndex)
    $mojibake = $content.Substring($startIndex, $endIndex - $startIndex)
    $after = $content.Substring($endIndex)

    $chars = $mojibake.ToCharArray()
    $bytes = New-Object byte[] $chars.Length
    for ($i = 0; $i -lt $chars.Length; $i++) {
        $val = [int]$chars[$i]
        $bytes[$i] = [byte]($val -band 0xFF)
    }
    
    $decoded = [System.Text.Encoding]::UTF8.GetString($bytes)
    
    $newContent = $before + $decoded + $after
    [System.IO.File]::WriteAllText("c:\Users\user\Desktop\YUDHISTRA - Copy\app.js", $newContent, [System.Text.Encoding]::UTF8)
    Write-Host "Fixed mojibake successfully."
} else {
    Write-Host "Could not find target strings."
}
