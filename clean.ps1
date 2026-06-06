$html = Get-Content index.html -Raw
$html = $html -replace ' data-i18n="lbl_[^"]+"', ''
$html = $html -replace ' data-i18n="srv_[^"]+"', ''
$html = $html -replace ' data-i18n="use_[^"]+"', ''
$html = $html -replace ' data-i18n="btn_visit"', ''
Set-Content -Path index.html -Value $html -Encoding UTF8
Write-Host "Fixed broken i18n tags in index.html"
