const fs = require('fs');
const path = require('path');
const { getAllServices } = require('./db');
const { getEmbedding } = require('./ollama');
const vectorStore = require('./vectorStore');

const META_PATH = path.join(__dirname, '../data/index-meta.json');

const NOISE_VALUES = new Set(['-', '–', '0', 'subcontratado', 'según servicio', 'instrucción interna', 'instruccion interna']);
function usefulText(v) {
  return v && v.trim() && !NOISE_VALUES.has(v.trim().toLowerCase());
}

function buildText(service) {
  const parts = [service.servicio_nombre];
  if (service.unidad_nombre) parts.push(service.unidad_nombre);
  if (usefulText(service.servicio_norma)) parts.push(service.servicio_norma.trim());
  if (service.servicio_es_grupo === 1) parts.push('grupo de servicios');
  return parts.join(' - ');
}

function saveMeta(meta) {
  const dir = path.dirname(META_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(META_PATH, JSON.stringify(meta), 'utf8');
}

function getMeta() {
  if (!fs.existsSync(META_PATH)) return null;
  try { return JSON.parse(fs.readFileSync(META_PATH, 'utf8')); }
  catch { return null; }
}

async function runIndex({ onProgress } = {}) {
  const start = Date.now();
  const services = await getAllServices();
  const entries = [];
  const BATCH = 10;
  let processed = 0;

  for (let i = 0; i < services.length; i += BATCH) {
    const batch = services.slice(i, i + BATCH);
    await Promise.all(
      batch.map(async (svc) => {
        const text = buildText(svc);
        try {
          const embedding = await getEmbedding(text);
          entries.push({
            id: String(svc.servicio_id),
            text,
            metadata: {
              nombre: svc.servicio_nombre,
              codigo: svc.servicio_codigo,
              unidad: svc.unidad_nombre || '',
              correo: svc.unidad_correo || '',
              es_grupo: svc.servicio_es_grupo === 1,
              norma: usefulText(svc.servicio_norma) ? svc.servicio_norma.trim() : '',
              acreditacion: usefulText(svc.acreditacion) ? svc.acreditacion.trim() : '',
            },
            embedding,
          });
        } catch {
          // skip failed service
        }
      })
    );
    processed += batch.length;
    if (onProgress) onProgress(processed, services.length);
  }

  vectorStore.save(entries);
  const duration = Math.round((Date.now() - start) / 1000);
  saveMeta({ lastIndexed: new Date().toISOString(), total: entries.length, duration });
  return { total: entries.length, duration };
}

module.exports = { runIndex, getMeta };
