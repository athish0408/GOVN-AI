const fs = require('fs');
const path = require('path');

const files = ['app.js', 'index.html'];

files.forEach(file => {
    let content = fs.readFileSync(path.join(__dirname, file), 'utf8');
    
    // Replace names
    content = content.replace(/Public Works/g, 'Public Department');
    content = content.replace(/Water Board/g, 'Water Department');
    content = content.replace(/Electricity Board/g, 'Electricity Department');
    content = content.replace(/Municipality/g, 'Municipal Department');
    
    // Also, update the select options in app.js for translation
    content = content.replace(/dept_pw: 'Public Department'/g, "dept_pw: 'Public Department'");
    content = content.replace(/dept_water: 'Water Department'/g, "dept_water: 'Water Department'");
    content = content.replace(/dept_elec: 'Electricity Department'/g, "dept_elec: 'Electricity Department'");
    content = content.replace(/dept_muni: 'Municipal Department'/g, "dept_muni: 'Municipal Department'");
    
    fs.writeFileSync(path.join(__dirname, file), content, 'utf8');
});
console.log('Replaced department names in app.js and index.html');
