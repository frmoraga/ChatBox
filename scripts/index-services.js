require('dotenv').config();
const indexer = require('../src/indexer');

async function main() {
  console.log('Cargando servicios desde MySQL...');
  const { total, duration } = await indexer.runIndex({
    onProgress: (processed, total) => {
      process.stdout.write(`\r  Procesados: ${processed}/${total}`);
    },
  });
  console.log(`\nÍndice guardado: ${total} servicios en ${duration}s`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Error durante indexación:', err.message);
  process.exit(1);
});
