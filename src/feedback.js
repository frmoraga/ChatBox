const fs = require('fs');
const path = require('path');

const FEEDBACK_PATH = path.join(__dirname, '../data/feedback.jsonl');

function logFeedback({ query, response, rating }) {
  const entry = {
    ts: new Date().toISOString(),
    query,
    rating, // 1 = positivo, -1 = negativo
    responseSnippet: (response || '').slice(0, 300),
  };
  const dir = path.dirname(FEEDBACK_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(FEEDBACK_PATH, JSON.stringify(entry) + '\n', 'utf8');
}

function getFeedbackStats() {
  if (!fs.existsSync(FEEDBACK_PATH)) {
    return { total: 0, positive: 0, negative: 0, positivePct: 0, recent: [] };
  }
  const entries = fs.readFileSync(FEEDBACK_PATH, 'utf8')
    .split('\n').filter(Boolean)
    .map(l => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);

  const positive = entries.filter(e => e.rating === 1).length;
  const negative = entries.filter(e => e.rating === -1).length;
  const total = entries.length;

  return {
    total,
    positive,
    negative,
    positivePct: total > 0 ? Math.round(positive / total * 100) : 0,
    recent: entries.slice(-20).reverse(),
  };
}

module.exports = { logFeedback, getFeedbackStats };
