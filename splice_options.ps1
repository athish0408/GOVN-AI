$appPath = "c:\Users\user\Desktop\YUDHISTRA - Copy\app.js"
$content = [System.IO.File]::ReadAllText($appPath, [System.Text.Encoding]::UTF8)

$additionalOptions = @"
    const optionsMl = {
        "Public Department": [
            "പ്രധാന റോഡിലെ വലിയ കുഴി ഗതാഗത തടസ്സമുണ്ടാക്കുന്നു.",
            "റോഡിന്റെ ഉപരിതലം മോശമായി തകർന്നിരിക്കുന്നു, അടിയന്തര അറ്റകുറ്റപ്പണി ആവശ്യമാണ്.",
            "തകർന്ന നടപ്പാത കാൽനടയാത്രക്കാർക്ക് ബുദ്ധിമുട്ടുണ്ടാക്കുന്നു."
        ],
        "Water Department": [
            "നടപ്പാതയിലെ പൊട്ടിയ പൈപ്പിൽ നിന്ന് ശക്തമായ ജലചോർച്ച.",
            "ഈ പ്രദേശത്തെ കുടിവെള്ള വിതരണം മലിനമായിരിക്കുന്നു.",
            "തുറന്ന ഡ്രെയിനേജ് റോഡിലേക്ക് കവിഞ്ഞൊഴുകുന്നു."
        ],
        "Electricity Department": [
            "ദിവസങ്ങളായി കത്താത്ത പൊട്ടിയ തെരുവ് വിളക്ക്.",
            "താമസസ്ഥലത്തിന് സമീപം അപകടകരമായി തൂങ്ങിക്കിടക്കുന്ന വൈദ്യുത കമ്പി.",
            "ഇടയ്ക്കിടെയുള്ള വൈദ്യുതി തടസ്സവും വോൾട്ടേജ് വ്യതിയാനങ്ങളും."
        ],
        "Municipal Department": [
            "താമസസ്ഥലത്തിന് സമീപം ശേഖരിക്കാത്ത മാലിന്യം കുന്നുകൂടിക്കിടക്കുന്നു.",
            "പൊതു മാലിന്യ വീപ്പകൾ നിറഞ്ഞ് ദുർഗന്ധം വമിക്കുന്നു.",
            "അയൽപക്കത്ത് തെരുവുനായ്ക്കളുടെ ശല്യം."
        ],
        "Other": [
            "അധികാരികളുടെ ശ്രദ്ധ ആവശ്യമായ പൊതു ശല്യം.",
            "പ്രാദേശിക സമൂഹത്തെ ബാധിക്കുന്ന പൊതുവായ പൗരപ്രശ്നം."
        ]
    };
    
    const optionsKn = {
        "Public Department": [
            "ಮುಖ್ಯ ರಸ್ತೆಯಲ್ಲಿರುವ ದೊಡ್ಡ ಗುಂಡಿ ಸಂಚಾರಕ್ಕೆ ಅಡ್ಡಿಯಾಗುತ್ತಿದೆ.",
            "ರಸ್ತೆಯ ಮೇಲ್ಮೈ ತೀವ್ರವಾಗಿ ಹಾನಿಗೊಳಗಾಗಿದೆ, ತುರ್ತು ದುರಸ್ತಿ ಅಗತ್ಯವಿದೆ.",
            "ಒಡೆದ ಕಾಲುದಾರಿ ಪಾದಚಾರಿಗಳಿಗೆ ನಡೆಯಲು ಕಷ್ಟಕರವಾಗುತ್ತಿದೆ."
        ],
        "Water Department": [
            "ಕಾಲುದಾರಿಯಲ್ಲಿ ಒಡೆದ ಪೈಪ್‌ನಿಂದ ತೀವ್ರ ನೀರಿನ ಸೋರಿಕೆ.",
            "ಈ ಪ್ರದೇಶದಲ್ಲಿ ಕುಡಿಯುವ ನೀರು ಕಲುಷಿತಗೊಂಡಿದೆ.",
            "ತೆರೆದ ಚರಂಡಿ ರಸ್ತೆಗೆ ಉಕ್ಕಿ ಹರಿಯುತ್ತಿದೆ."
        ],
        "Electricity Department": [
            "ಹಲವು ದಿನಗಳಿಂದ ಉರಿಯದ ಒಡೆದ ಬೀದಿ ದೀಪ.",
            "ವಸತಿ ಪ್ರದೇಶದ ಬಳಿ ಅಪಾಯಕಾರಿಯಾಗಿ ನೇತಾಡುತ್ತಿರುವ ವಿದ್ಯುತ್ ತಂತಿ.",
            "ಆಗಾಗ್ಗೆ ವಿದ್ಯುತ್ ಕಡಿತ ಮತ್ತು ವೋಲ್ಟೇಜ್ ಏರಿಳಿತಗಳು."
        ],
        "Municipal Department": [
            "ವಸತಿ ಪ್ರದೇಶದ ಬಳಿ ವಿಲೇವಾರಿಯಾಗದ ಕಸದ ರಾಶಿ.",
            "ಸಾರ್ವಜನಿಕ ಕಸದ ತೊಟ್ಟಿಗಳು ತುಂಬಿ ದುರ್ವಾಸನೆ ಬೀರುತ್ತಿವೆ.",
            "ನೆರೆಹೊರೆಯಲ್ಲಿ ಬೀದಿ ಪ್ರಾಣಿಗಳ ಹಾವಳಿ."
        ],
        "Other": [
            "ಅಧಿಕಾರಿಗಳ ಗಮನ ಅಗತ್ಯವಿರುವ ಸಾರ್ವಜನಿಕ ಉಪದ್ರವ.",
            "ಸ್ಥಳೀಯ ಸಮುದಾಯದ ಮೇಲೆ ಪರಿಣಾಮ ಬೀರುವ ಸಾಮಾನ್ಯ ನಾಗರಿಕ ಸಮಸ್ಯೆ."
        ]
    };

    const options = currentLang === 'ta' ? optionsTa : (currentLang === 'hi' ? optionsHi : (currentLang === 'ml' ? optionsMl : (currentLang === 'kn' ? optionsKn : optionsEn)));
"@

$target = "const options = currentLang === 'ta' ? optionsTa : (currentLang === 'hi' ? optionsHi : optionsEn);"

if ($content.Contains($target)) {
    $content = $content.Replace($target, $additionalOptions)
    [System.IO.File]::WriteAllText($appPath, $content, [System.Text.Encoding]::UTF8)
    Write-Host "Injected AI options successfully"
} else {
    Write-Host "Target string not found in app.js"
}
