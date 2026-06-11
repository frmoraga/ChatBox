const messagesEl = document.getElementById('messages');
const form = document.getElementById('chat-form');
const input = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const statusBadge = document.getElementById('status-badge');

let history = [];
let isStreaming = false;

async function checkStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    if (data.indexed > 0) {
      statusBadge.textContent = `${data.indexed} servicios`;
      statusBadge.className = 'badge badge-ready';
    } else {
      statusBadge.textContent = 'Sin indexar';
      statusBadge.className = 'badge badge-error';
    }
  } catch {
    statusBadge.textContent = 'Sin conexión';
    statusBadge.className = 'badge badge-error';
  }
}

function appendMessage(role, content = '') {
  const div = document.createElement('div');
  div.className = `message ${role}`;
  const label = document.createElement('div');
  label.className = 'message-label';
  label.textContent = role === 'user' ? 'Tú' : 'DICTUC';
  div.appendChild(label);
  const inner = document.createElement('div');
  inner.className = 'message-content';
  inner.innerHTML = content;
  div.appendChild(inner);
  messagesEl.appendChild(div);
  scrollToBottom();
  return inner;
}

function showTyping() {
  const div = document.createElement('div');
  div.className = 'message assistant';
  div.id = 'typing';
  div.innerHTML = '<div class="message-label">DICTUC</div><div class="message-content"><div class="typing-indicator"><span></span><span></span><span></span></div></div>';
  messagesEl.appendChild(div);
  scrollToBottom();
}

function removeTyping() {
  document.getElementById('typing')?.remove();
}

function renderContactCards(contacts) {
  if (!contacts || contacts.length === 0) return null;
  const wrapper = document.createElement('div');
  wrapper.className = 'contact-cards';
  const label = document.createElement('p');
  label.className = 'contact-label';
  label.textContent = 'Unidades que pueden ayudarte:';
  wrapper.appendChild(label);
  for (const c of contacts) {
    const card = document.createElement('a');
    card.className = 'contact-card';
    card.href = `mailto:${c.correo}`;
    card.title = `Enviar correo a ${c.unidad}`;
    card.innerHTML = `
      <span class="contact-icon">✉</span>
      <span class="contact-info">
        <strong>${escapeHtml(c.unidad)}</strong>
        <span>${escapeHtml(c.correo)}</span>
      </span>
      <span class="contact-btn">Contactar</span>`;
    wrapper.appendChild(card);
  }
  return wrapper;
}

function renderFeedbackBar(query, getResponse) {
  const bar = document.createElement('div');
  bar.className = 'feedback-bar';
  bar.innerHTML = `
    <span class="feedback-label">¿Fue útil esta respuesta?</span>
    <button class="feedback-btn" data-rating="1" title="Sí, fue útil">👍</button>
    <button class="feedback-btn" data-rating="-1" title="No fue útil">👎</button>`;

  bar.querySelectorAll('.feedback-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const rating = parseInt(btn.dataset.rating);
      try {
        await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, response: getResponse(), rating }),
        });
      } catch { /* best-effort */ }
      bar.innerHTML = `<span class="feedback-thanks">${rating === 1 ? '¡Gracias por tu valoración!' : 'Gracias, lo tendremos en cuenta.'}</span>`;
    });
  });
  return bar;
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderText(text) {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^[\*\-] (.+)$/gm, '<li>$1</li>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/(<li>.*<\/li>\n{0,2})+/gs, m => `<ul>${m.replace(/\n+/g, '')}</ul>`)
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^(?!<)(.+)/, '<p>$1</p>');
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

async function sendMessage(text) {
  if (isStreaming || !text.trim()) return;
  isStreaming = true;
  sendBtn.disabled = true;

  appendMessage('user', `<p>${escapeHtml(text)}</p>`);
  showTyping();

  let fullResponse = '';
  let pendingContacts = null;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, history }),
    });

    // Prepare message wrapper but don't add to DOM yet —
    // typing indicator stays visible until the first text chunk arrives
    const msgWrapper = document.createElement('div');
    msgWrapper.className = 'message assistant';
    const msgLabel = document.createElement('div');
    msgLabel.className = 'message-label';
    msgLabel.textContent = 'DICTUC';
    msgWrapper.appendChild(msgLabel);
    const contentEl = document.createElement('div');
    contentEl.className = 'message-content';
    msgWrapper.appendChild(contentEl);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let rawText = '';
    let revealed = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = decoder.decode(value).split('\n');
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6);
        if (payload === '[DONE]') break;
        try {
          const { chunk, error, contacts } = JSON.parse(payload);
          if (contacts) { pendingContacts = contacts; continue; }
          if (error) { rawText += `\n[Error: ${error}]`; break; }
          if (chunk) {
            if (!revealed) {
              removeTyping();
              messagesEl.appendChild(msgWrapper);
              revealed = true;
            }
            rawText += chunk;
            fullResponse = rawText;
            contentEl.innerHTML = renderText(rawText);
            scrollToBottom();
          }
        } catch { /* skip malformed */ }
      }
    }

    // If nothing was revealed (empty response), swap typing for empty message
    if (!revealed) {
      removeTyping();
      messagesEl.appendChild(msgWrapper);
    }

    // Append contact cards — only show units the LLM actually mentioned
    if (pendingContacts) {
      const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const responseLower = norm(fullResponse);
      const mentioned = pendingContacts.filter(c => responseLower.includes(norm(c.unidad)));
      const toShow = mentioned.length > 0 ? mentioned : pendingContacts.slice(0, 1);
      const cards = renderContactCards(toShow);
      if (cards) { msgWrapper.appendChild(cards); scrollToBottom(); }
    }

    // Append feedback bar
    const capturedResponse = fullResponse;
    const feedbackBar = renderFeedbackBar(text, () => capturedResponse);
    msgWrapper.appendChild(feedbackBar);
    scrollToBottom();

    history.push({ role: 'user', content: text });
    history.push({ role: 'assistant', content: fullResponse });
    if (history.length > 20) history = history.slice(-20);

  } catch (err) {
    removeTyping();
    appendMessage('assistant', `<p>Error de conexión: ${escapeHtml(err.message)}</p>`);
  } finally {
    isStreaming = false;
    sendBtn.disabled = false;
    input.focus();
  }
}

// Auto-resize textarea
input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 140) + 'px';
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const text = input.value.trim();
    if (text) { input.value = ''; input.style.height = 'auto'; sendMessage(text); }
  }
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (text) { input.value = ''; input.style.height = 'auto'; sendMessage(text); }
});

checkStatus();
