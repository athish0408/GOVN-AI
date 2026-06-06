const fs = require('fs');
let html = fs.readFileSync('index.html', 'utf8');

html = html.replace(/ data-i18n="lbl_[^"]+"/g, '');
html = html.replace(/ data-i18n="srv_[^"]+"/g, '');
html = html.replace(/ data-i18n="use_[^"]+"/g, '');
html = html.replace(/ data-i18n="btn_visit"/g, '');

fs.writeFileSync('index.html', html, 'utf8');
console.log('Fixed broken i18n tags in index.html');
