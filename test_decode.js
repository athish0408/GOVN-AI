const fs = require('fs');

function decodeMojibake(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
        bytes[i] = text.charCodeAt(i) & 0xFF; // Get the raw byte
    }
    return new TextDecoder('utf-8').decode(bytes);
}

const input = "à¤ªà¥‹à¤°à¥ à¤Ÿà¤² à¤®à¥‡à¤‚ à¤†à¤ªà¤•à¤¾ à¤¸à¥ à¤µà¤¾à¤—à¤¤ à¤¹à¥ˆ";
console.log(decodeMojibake(input));
