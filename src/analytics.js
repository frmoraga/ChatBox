const fs = require('fs');
const path = require('path');

const LOG_PATH = path.join(__dirname, '..', 'data', 'analytics.jsonl');
const STOPWORDS = new Set(['para', 'como', 'que', 'con', 'una', 'los', 'las', 'del', 'por', 'sobre', 'necesito', 'quiero', 'busco', 'tengo', 'hacer']);

function logQuery({ query, results, topScore, hasContact }) {
  const entry = {
    ts: new Date().toISOString(),
    query,
    results: results.slice(0, 5).map(r => ({
      nombre: r.metadata.nombre,
      unidad: r.metadata.unidad,
    })),
    topScore: Math.round((topScore || 0) * 10000) / 10000,
    hasContact,
    lowConfidence: (topScore || 0) < 0.45,
  };
  const dir = path.dirname(LOG_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(LOG_PATH, JSON.stringify(entry) + '\n', 'utf8');
}

function readLogs() {
  if (!fs.existsSync(LOG_PATH)) return [];
  return fs.readFileSync(LOG_PATH, 'utf8')
    .split('\n').filter(Boolean)
    .map(line => { try { return JSON.parse(line); } catch { return null; } })
    .filter(Boolean);
}

function getStats() {
  const logs = readLogs();
  const today = new Date().toISOString().slice(0, 10);

  // Queries per day (last 14 days)
  const queriesPerDay = {};
  for (const log of logs) {
    const d = log.ts.slice(0, 10);
    queriesPerDay[d] = (queriesPerDay[d] || 0) + 1;
  }

  // Top terms (excluding stopwords)
  const termFreq = {};
  for (const log of logs) {
    const terms = log.query
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length > 3 && !STOPWORDS.has(t));
    for (const t of terms) termFreq[t] = (termFreq[t] || 0) + 1;
  }
  const topTerms = Object.entries(termFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);

  const lowConfidence = logs.filter(l => l.lowConfidence);

  return {
    total: logs.length,
    today: (queriesPerDay[today] || 0),
    lowConfidenceCount: lowConfidence.length,
    lowConfidencePct: logs.length > 0 ? Math.round(lowConfidence.length / logs.length * 100) : 0,
    topTerms,
    queriesPerDay,
    lowConfidenceQueries: lowConfidence.slice(-30).reverse(),
    recent: logs.slice(-50).reverse(),
  };
}

module.exports = { logQuery, readLogs, getStats };
