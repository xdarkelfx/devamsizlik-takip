const localtunnel = require('localtunnel');

(async () => {
  try {
    const tunnel = await localtunnel({ port: 3000, subdomain: 'devamsizlik-okul' });
    console.log(`\n🌐 İnternet adresi: ${tunnel.url}`);
    console.log(`\n💡 Öğretmenler bu adresi kullanarak giriş yapabilir:`);
    console.log(`   ${tunnel.url}\n`);
    
    tunnel.on('close', () => {
      console.log('Tünel kapandı');
    });

    tunnel.on('error', (err) => {
      console.error('Tünel hatası:', err);
    });
  } catch (err) {
    console.error('Tünel oluşturulamadı:', err.message);
  }
})();
