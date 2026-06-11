const { getEmbedding, streamChat } = require('./ollama');
const vectorStore = require('./vectorStore');
const analytics = require('./analytics');

const SYSTEM_PROMPT = `Eres el asistente virtual de DICTUC, empresa de servicios de ingeniería y laboratorio de la Pontificia Universidad Católica de Chile.

Tu función es ayudar a los usuarios a encontrar el servicio DICTUC que mejor se ajuste a su necesidad.

Instrucciones:
- Responde SOLO con información de los servicios del contexto proporcionado.
- Dirígete directamente al usuario usando "tú". Nunca hables en tercera persona sobre él (no uses "el usuario está interesado en..." ni frases similares).
- Presenta los servicios más relevantes de forma clara: nombre del servicio y la unidad que lo ofrece.
- Si hay varios servicios relacionados, enuméralos brevemente (máximo 5).
- Menciona siempre la unidad responsable de cada servicio.
- Si no hay servicios relevantes en el contexto, díselo claramente y sugiere contactar a DICTUC.
- Sé conciso: una o dos oraciones de presentación, luego la lista de servicios si aplica.
- No inventes ni asumas servicios fuera del contexto.
- Siempre menciona el nombre exacto de la unidad al hablar de sus servicios.
- Si el servicio tiene norma o metodología (campo "Norma"), menciónala brevemente, ej: "según norma NCh 1017" o "basado en ASTM A90".
- Si el servicio tiene acreditación (campo "Acreditación"), puedes indicarlo como valor agregado, ej: "servicio acreditado LE 150".
- No incluyas códigos de servicios en tu respuesta (ej. [MURO01], [COD123]). Solo usa el nombre del servicio.
- Responde siempre en español.`;

function buildContext(results) {
  if (results.length === 0) return 'No se encontraron servicios relacionados.';

  const groups = {};
  for (const r of results) {
    const unit = r.metadata.unidad || 'Sin unidad';
    if (!groups[unit]) groups[unit] = [];
    const entry = { nombre: r.metadata.nombre };
    if (usefulMeta(r.metadata.norma)) entry.norma = r.metadata.norma;
    if (usefulMeta(r.metadata.acreditacion)) entry.acreditacion = r.metadata.acreditacion;
    groups[unit].push(entry);
  }

  let context = 'Servicios DICTUC disponibles:\n\n';
  for (const [unit, services] of Object.entries(groups)) {
    context += `Unidad: ${unit}\n`;
    for (const svc of services) {
      context += `  • ${svc.nombre}`;
      if (svc.norma) context += ` | Norma: ${svc.norma}`;
      if (svc.acreditacion) context += ` | Acreditación: ${svc.acreditacion}`;
      context += '\n';
    }
    context += '\n';
  }
  return context;
}

function usefulMeta(v) {
  return v && v.trim() && v.trim() !== '-';
}

function getContactCards(results) {
  const seen = new Set();
  const cards = [];
  for (const r of results) {
    const key = r.metadata.unidad;
    if (key && r.metadata.correo && !seen.has(key)) {
      seen.add(key);
      cards.push({ unidad: r.metadata.unidad, correo: r.metadata.correo });
    }
    if (cards.length >= 10) break;
  }
  return cards;
}

async function* ragQuery(userMessage, history = []) {
  if (vectorStore.count() === 0) {
    yield 'El índice de servicios aún no está disponible. Ejecuta el script de indexación primero.';
    return;
  }

  const queryEmbedding = await getEmbedding(userMessage);
  const { results, topVecScore } = vectorStore.hybridSearch(queryEmbedding, userMessage, 10);

  const contactCards = getContactCards(results);

  if (contactCards.length > 0) {
    yield { __type: 'contacts', data: contactCards };
  }

  const context = buildContext(results);
  const augmentedMessage = `Consulta del usuario: ${userMessage}\n\n---\n${context}`;

  yield* streamChat(SYSTEM_PROMPT, augmentedMessage, history);

  analytics.logQuery({ query: userMessage, results, topScore: topVecScore, hasContact: contactCards.length > 0 });
}

module.exports = { ragQuery };
