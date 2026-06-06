$jsonPath = "C:\Users\user\.gemini\antigravity\brain\2eda0093-2e9b-41e8-908b-3b581077079d\scratch\patch_data.json"
if (Test-Path $jsonPath) {
    $data = Get-Content $jsonPath -Raw | ConvertFrom-Json
    
    $newTrans = @{
        'ta' = @{ nav_govt_services="அரசு சேவைகள்"; citizen_services_directory="குடிமக்கள் சேவைகள் கோப்பகம்"; tbl_service_name="சேவை பெயர்"; tbl_service_use="பயன்பாடு"; tbl_official_link="அதிகாரப்பூர்வ இணைப்பு" }
        'hi' = @{ nav_govt_services="सरकारी सेवाएँ"; citizen_services_directory="नागरिक सेवा निर्देशिका"; tbl_service_name="सेवा का नाम"; tbl_service_use="उपयोग"; tbl_official_link="आधिकारिक लिंक" }
        'ml' = @{ nav_govt_services="സർക്കാർ സേവനങ്ങൾ"; citizen_services_directory="പൗര സേവന ഡയറക്ടറി"; tbl_service_name="സേവനത്തിന്റെ പേര്"; tbl_service_use="ഉപയോഗം"; tbl_official_link="ഔദ്യോഗിക ലിങ്ക്" }
        'kn' = @{ nav_govt_services="ಸರ್ಕಾರಿ ಸೇವೆಗಳು"; citizen_services_directory="ನಾಗರಿಕ ಸೇವೆಗಳ ಡೈರೆಕ್ಟರಿ"; tbl_service_name="ಸೇವೆಯ ಹೆಸರು"; tbl_service_use="ಉಪಯೋಗ"; tbl_official_link="ಅಧಿಕೃತ ಲಿಂಕ್" }
        'te' = @{ nav_govt_services="ప్రభుత్వ సేవలు"; citizen_services_directory="పౌర సేవల డైరెక్టరీ"; tbl_service_name="సేవ పేరు"; tbl_service_use="ఉపయోగం"; tbl_official_link="అధికారిక లింక్" }
        'mr' = @{ nav_govt_services="सरकारी सेवा"; citizen_services_directory="नागरिक सेवा निर्देशिका"; tbl_service_name="सेवेचे नाव"; tbl_service_use="वापर"; tbl_official_link="अधिकृत लिंक" }
        'gu' = @{ nav_govt_services="સરકારી સેવાઓ"; citizen_services_directory="નાગરિક સેવા નિર્દેશિકા"; tbl_service_name="સેવાનું નામ"; tbl_service_use="ઉપયોગ"; tbl_official_link="સત્તાવાર લિંક" }
        'bn' = @{ nav_govt_services="সরকারি পরিষেবা"; citizen_services_directory="নাগরিক পরিষেবা ডিরেক্টরি"; tbl_service_name="পরিষেবার নাম"; tbl_service_use="ব্যবহার"; tbl_official_link="অফিসিয়াল লিঙ্ক" }
        'pa' = @{ nav_govt_services="ਸਰਕਾਰੀ ਸੇਵਾਵਾਂ"; citizen_services_directory="ਨਾਗਰਿਕ ਸੇਵਾਵਾਂ ਡਾਇਰੈਕਟਰੀ"; tbl_service_name="ਸੇਵਾ ਦਾ ਨਾਮ"; tbl_service_use="ਵਰਤੋਂ"; tbl_official_link="ਅਧਿਕਾਰਤ ਲਿੰਕ" }
        'ur' = @{ nav_govt_services="سرکاری خدمات"; citizen_services_directory="شہری خدمات کی ڈائرکٹری"; tbl_service_name="سروس کا نام"; tbl_service_use="استعمال"; tbl_official_link="سرکاری لنک" }
        'or' = @{ nav_govt_services="ସରକାରୀ ସେବା"; citizen_services_directory="ନାଗରିକ ସେବା ନିର୍ଦ୍ଦେଶିକା"; tbl_service_name="ସେବାର ନାମ"; tbl_service_use="ବ୍ୟବହାର"; tbl_official_link="ଅଫିସିଆଲ୍ ଲିଙ୍କ୍" }
        'as' = @{ nav_govt_services="চৰকাৰী সেৱা"; citizen_services_directory="নাগৰিক সেৱা নিৰ্দেশিকা"; tbl_service_name="সেৱাৰ নাম"; tbl_service_use="ব্যৱহাৰ"; tbl_official_link="চৰকাৰী লিংক" }
    }

    foreach ($lang in $newTrans.Keys) {
        if ($data.$lang) {
            foreach ($key in $newTrans[$lang].Keys) {
                $data.$lang | Add-Member -MemberType NoteProperty -Name $key -Value $newTrans[$lang][$key] -Force
            }
        }
    }

    $jsonStr = $data | ConvertTo-Json -Depth 5 -Compress
    [System.IO.File]::WriteAllText($jsonPath, $jsonStr, [System.Text.Encoding]::UTF8)
    Write-Host "Updated patch_data.json successfully."
} else {
    Write-Host "patch_data.json not found!"
}
