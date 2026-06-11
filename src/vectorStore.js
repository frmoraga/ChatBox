const fs = require('fs');
const path = require('path');

const STORE_PATH = path.join(__dirname, '..', 'data', 'embeddings.json');
const BM25_K1 = 1.5;
const BM25_B = 0.75;
const RRF_K = 60;

let _entries = null;
let _bm25 = null;

// Tokenizer with accent stripping for Spanish
function tokenize(text) {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 1);
}

function buildBM25(entries) {
  const docs = entries.map(e => tokenize(e.text));
  const N = docs.length;
  const avgdl = N > 0 ? docs.reduce((s, d) => s + d.length, 0) / N : 1;

  const df = {};
  const tfs = docs.map(tokens => {
    const freq = {};
    for (const t of tokens) freq[t] = (freq[t] || 0) + 1;
    return freq;
  });
  for (const freq of tfs) {
    for (const t of Object.keys(freq)) df[t] = (df[t] || 0) + 1;
  }
  return { N, avgdl, df, tfs, docs };
}

function bm25Search(query, topK = 30) {
  if (!_bm25) return [];
  const { N, avgdl, df, tfs, docs } = _bm25;
  const queryTerms = [...new Set(tokenize(query))];
  if (queryTerms.length === 0) return [];

  const scores = tfs.map((freq, idx) => {
    const dl = docs[idx].length;
    let score = 0;
    for (const term of queryTerms) {
      const f = freq[term] || 0;
      if (f === 0) continue;
      const idf = Math.log((N - (df[term] || 0) + 0.5) / ((df[term] || 0) + 0.5) + 1);
      const tfNorm = (f * (BM25_K1 + 1)) / (f + BM25_K1 * (1 - BM25_B + BM25_B * dl / avgdl));
      score += idf * tfNorm;
    }
    return { idx, score };
  });

  return scores.filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, topK);
}

function cosineSimilarity(a, b) {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Maximal Marginal Relevance: balances relevance with diversity among results
function mmrSelect(candidates, topK, lambda = 0.65) {
  if (candidates.length <= topK) return candidates;
  const selected = [];
  const remaining = [...candidates];

  // First pick: highest RRF score
  selected.push(remaining.shift());

  while (selected.length < topK && remaining.length > 0) {
    let bestScore = -Infinity;
    let bestIdx = 0;

    for (let i = 0; i < remaining.length; i++) {
      const relevance = remaining[i].rrfScore;
      const maxSim = Math.max(...selected.map(s =>
        cosineSimilarity(remaining[i].embedding, s.embedding)
      ));
      const mmrScore = lambda * relevance - (1 - lambda) * maxSim;
      if (mmrScore > bestScore) {
        bestScore = mmrScore;
        bestIdx = i;
      }
    }
    selected.push(remaining.splice(bestIdx, 1)[0]);
  }
  return selected;
}

function getEntries() {
  if (_entries !== null) return _entries;
  if (!fs.existsSync(STORE_PATH)) { _entries = []; return _entries; }
  _entries = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
  if (_entries.length > 0) _bm25 = buildBM25(_entries);
  return _entries;
}

function load() { return getEntries(); }

function save(entries) {
  const dir = path.dirname(STORE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(entries, null, 2));
  _entries = entries;
  _bm25 = entries.length > 0 ? buildBM25(entries) : null;
}

function reload() {
  _entries = null;
  _bm25 = null;
  return getEntries();
}

function hybridSearch(queryEmbedding, queryText, topK = 8) {
  const entries = getEntries();
  if (entries.length === 0) return { results: [], topVecScore: 0 };

  // Vector search top-50
  const vecRanked = entries
    .map((entry, idx) => ({ idx, score: cosineSimilarity(queryEmbedding, entry.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);

  const topVecScore = vecRanked.length > 0 ? vecRanked[0].score : 0;

  // BM25 search top-30
  const bm25Ranked = bm25Search(queryText, 30);

  // Reciprocal Rank Fusion
  const rrf = {};
  vecRanked.forEach(({ idx }, rank) => {
    rrf[idx] = (rrf[idx] || 0) + 1 / (RRF_K + rank + 1);
  });
  bm25Ranked.forEach(({ idx }, rank) => {
    rrf[idx] = (rrf[idx] || 0) + 1 / (RRF_K + rank + 1);
  });

  // Get pool of candidates (more than topK so MMR can pick from them)
  const pool = Object.entries(rrf)
    .map(([idx, rrfScore]) => ({ ...entries[parseInt(idx)], rrfScore }))
    .sort((a, b) => b.rrfScore - a.rrfScore)
    .slice(0, topK * 3);

  // Apply MMR to diversify the final results
  const results = mmrSelect(pool, topK);

  return { results, topVecScore };
}

// Keep for backward compat
function search(queryEmbedding, topK = 8) {
  const entries = getEntries();
  return entries
    .map(entry => ({ ...entry, score: cosineSimilarity(queryEmbedding, entry.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

function count() { return getEntries().length; }

module.exports = { load, save, reload, search, hybridSearch, count };
