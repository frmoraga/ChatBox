require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const cron = require('node-cron');
const { ragQuery } = require('./src/rag');
const vectorStore = require('./src/vectorStore');
const analytics = require('./src/analytics');
const indexer = require('./src/indexer');
const feedback = require('./src/feedback');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let _isIndexing = false;

// Re-indexación nocturna a las 2:00 AM
cron.schedule('0 2 * * *', async () => {
  if (_isIndexing) return;
  _isIndexing = true;
  console.log('[Cron] Iniciando re-indexación nocturna...');
  try {
    const { total, duration } = await indexer.runIndex();
    console.log(`[Cron] Re-indexación completada: ${total} servicios en ${duration}s`);
  } catch (err) {
    console.error('[Cron] Error en re-indexación:', err.message);
  } finally {
    _isIndexing = false;
  }
});

app.get('/api/status', (req, res) => {
  res.json({
    indexed: vectorStore.count(),
    ollamaUrl: process.env.OLLAMA_URL,
    chatModel: process.env.OLLAMA_CHAT_MODEL,
    embedModel: process.env.OLLAMA_EMBED_MODEL,
  });
});

app.get('/api/analytics', (req, res) => {
  res.json(analytics.getStats());
});

app.get('/api/meta', (req, res) => {
  res.json({
    indexMeta: indexer.getMeta(),
    isIndexing: _isIndexing,
  });
});

app.post('/api/reindex', async (req, res) => {
  if (_isIndexing) {
    return res.json({ status: 'running', message: 'Re-indexación ya en progreso' });
  }
  _isIndexing = true;
  res.json({ status: 'started', message: 'Re-indexación iniciada en background' });
  try {
    const { total, duration } = await indexer.runIndex();
    console.log(`[Manual] Re-indexación completada: ${total} servicios en ${duration}s`);
  } catch (err) {
    console.error('[Manual] Error en re-indexación:', err.message);
  } finally {
    _isIndexing = false;
  }
});

app.post('/api/feedback', (req, res) => {
  const { query, response, rating } = req.body;
  if (!query || ![-1, 1].includes(Number(rating))) {
    return res.status(400).json({ error: 'Parámetros inválidos' });
  }
  feedback.logFeedback({ query, response, rating: Number(rating) });
  res.json({ ok: true });
});

app.get('/api/feedback', (req, res) => {
  res.json(feedback.getFeedbackStats());
});

app.post('/api/reload', (req, res) => {
  vectorStore.reload();
  res.json({ indexed: vectorStore.count() });
});

// Streaming chat endpoint
app.post('/api/chat', async (req, res) => {
  const { message, history = [] } = req.body;
  if (!message?.trim()) return res.status(400).json({ error: 'message requerido' });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    for await (const chunk of ragQuery(message, history)) {
      if (typeof chunk === 'object' && chunk.__type === 'contacts') {
        res.write(`data: ${JSON.stringify({ contacts: chunk.data })}\n\n`);
      } else {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      }
    }
    res.write('data: [DONE]\n\n');
  } catch (err) {
    console.error('Error en chat:', err.message);
    res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
  } finally {
    res.end();
  }
});

app.listen(PORT, () => {
  const indexed = vectorStore.count();
  console.log(`DICTUC ChatBox corriendo en http://localhost:${PORT}`);
  console.log(`  Admin/Analytics: http://localhost:${PORT}/admin.html`);
  console.log(`  Re-indexación automática: diaria a las 02:00`);
  if (indexed === 0) {
    console.log('  AVISO: No hay embeddings. Ejecuta: npm run index');
  } else {
    console.log(`  ${indexed} servicios indexados y listos.`);
  }
});
