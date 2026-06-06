$appPath = "c:\Users\user\Desktop\YUDHISTRA - Copy\app.js"
$translationsPath = "c:\Users\user\Desktop\YUDHISTRA - Copy\translations_fixed.js"

$content = [System.IO.File]::ReadAllText($appPath, [System.Text.Encoding]::UTF8)
$newI18n = [System.IO.File]::ReadAllText($translationsPath, [System.Text.Encoding]::UTF8)

$startIndex = $content.IndexOf("const i18n = {")
$endIndex = $content.IndexOf("};function applyTranslations()")

if ($startIndex -ge 0 -and $endIndex -gt $startIndex) {
    # Include the "};" in the removal
    $before = $content.Substring(0, $startIndex)
    $after = $content.Substring($endIndex + 2) # +2 for "};"
    
    $newContent = $before + $newI18n + $after
    [System.IO.File]::WriteAllText($appPath, $newContent, [System.Text.Encoding]::UTF8)
    Write-Host "Replaced i18n successfully."
} else {
    Write-Host "Failed to find boundaries in app.js"
}
