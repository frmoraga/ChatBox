# DICTUC ChatBox

Asistente virtual de servicios para DICTUC — empresa de servicios de ingeniería y laboratorio de la Pontificia Universidad Católica de Chile.

Permite a los clientes externos describir su necesidad en lenguaje natural y obtener los servicios más relevantes del catálogo DICTUC, con normas técnicas, acreditaciones y contacto directo con la unidad responsable.

---

## Características

- **Búsqueda semántica híbrida** — combina similitud vectorial (coseno) y búsqueda por palabras clave (BM25) para máxima precisión
- **Diversificación de resultados** — MMR (Maximal Marginal Relevance) evita respuestas repetitivas con servicios similares
- **Normas y acreditaciones** — el asistente menciona la norma técnica (NCh, ASTM, ISO, SM, etc.) y acreditación de cada servicio cuando está disponible
- **Respuestas en streaming** — el texto aparece progresivamente, igual que ChatGPT
- **Tarjetas de contacto inteligentes** — solo muestra las unidades que el asistente mencionó en su respuesta
- **Re-indexación automática** — el catálogo se sincroniza con MySQL todas las noches a las 2:00 AM
- **Panel de administración** — analytics de consultas, feedback de usuarios y re-indexación manual
- **100% local y gratuito** — no depende de APIs externas de pago

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Servidor | Node.js + Express |
| LLM (chat) | [Ollama](https://ollama.com) → `llama3.1` |
| Embeddings | Ollama → `nomic-embed-text` (768 dimensiones) |
| Base de datos | MySQL (XAMPP) |
| Vector store | Archivo JSON local (`data/embeddings.json`) |
| Streaming | Server-Sent Events (SSE) |
| Scheduling | `node-cron` |

---

## Arquitectura RAG

```
Usuario escribe consulta
        ↓
Embedding de la consulta (nomic-embed-text)
        ↓
Búsqueda híbrida en vector store local
  ├── Coseno vectorial → top 50
  └── BM25 (K1=1.5, B=0.75) → top 30
        ↓
Fusión RRF (Reciprocal Rank Fusion, k=60)
        ↓
MMR (λ=0.65) → 10 resultados diversos
        ↓
Contexto con nombre, unidad, norma y acreditación
        ↓
LLM (llama3.1) genera respuesta en streaming → SSE → browser
        ↓
Filtro de tarjetas de contacto por unidades mencionadas
```

---

## Requisitos previos

- [Node.js](https://nodejs.org) v18 o superior
- [Ollama](https://ollama.com) corriendo localmente
- MySQL con XAMPP (o cualquier servidor MySQL)
- Modelos Ollama instalados:
  ```bash
  ollama pull llama3.1
  ollama pull nomic-embed-text
  ```

---

## Instalación

```bash
# 1. Clonar el repositorio
git clone https://github.com/frmoraga/ChatBox.git
cd ChatBox

# 2. Instalar dependencias
npm install

# 3. Configurar variables de entorno
cp .env.example .env
# Editar .env con tus valores
```

### Variables de entorno (`.env`)

```env
# Servidor
PORT=3000

# Ollama
OLLAMA_URL=http://localhost:11434
OLLAMA_CHAT_MODEL=llama3.1
OLLAMA_EMBED_MODEL=nomic-embed-text

# MySQL
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=nombre_base_de_datos
```

### Indexación inicial

```bash
npm run index
```

Este comando conecta a MySQL, genera embeddings para cada servicio y guarda el vector store en `data/embeddings.json`. Con ~8.000 servicios tarda aproximadamente 3 minutos.

### Iniciar el servidor

```bash
npm start
```

El chat estará disponible en `http://localhost:3000`
El panel de administración en `http://localhost:3000/admin.html`

---

## Estructura del proyecto

```
ChatBox/
├── server.js                  # Servidor Express, endpoints API, cron job
├── src/
│   ├── rag.js                 # Pipeline RAG: embedding → búsqueda → LLM
│   ├── vectorStore.js         # Búsqueda híbrida (BM25 + coseno + RRF + MMR)
│   ├── indexer.js             # Indexación desde MySQL, metadata
│   ├── ollama.js              # Integración con Ollama (embed + stream chat)
│   ├── db.js                  # Conexión MySQL, query de servicios
│   ├── analytics.js           # Registro de consultas (JSONL)
│   └── feedback.js            # Registro de feedback 👍/👎 (JSONL)
├── public/
│   ├── index.html             # Interfaz del chat
│   ├── chat.js                # Lógica frontend: streaming, tarjetas, feedback
│   ├── style.css              # Estilos (identidad visual DICTUC)
│   └── admin.html             # Dashboard de administración
├── scripts/
│   └── index-services.js      # CLI para indexación manual
├── data/                      # Generado en runtime (no versionado)
│   ├── embeddings.json        # Vector store (~165 MB)
│   ├── index-meta.json        # Timestamp de última indexación
│   ├── analytics.jsonl        # Log de consultas
│   └── feedback.jsonl         # Log de feedback
└── .env                       # Variables de entorno (no versionado)
```

---

## API

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/api/chat` | Streaming SSE de respuesta RAG |
| `GET` | `/api/status` | Estado del vector store y modelos |
| `GET` | `/api/meta` | Metadata de la última indexación |
| `POST` | `/api/reindex` | Dispara re-indexación manual (background) |
| `GET` | `/api/analytics` | Estadísticas de consultas |
| `POST` | `/api/feedback` | Registra feedback `{ query, response, rating }` |
| `GET` | `/api/feedback` | Estadísticas de feedback |

---

## Panel de administración

Accesible en `/admin.html`:

- **Estado del índice** — total de servicios indexados, fecha de última indexación, botón para re-indexar manualmente
- **Feedback** — porcentaje de valoraciones positivas y tabla de consultas con feedback negativo
- **Analytics** — total de consultas, score promedio, consultas recientes con detalle

---

## Re-indexación automática

El servidor ejecuta una re-indexación automática todos los días a las **2:00 AM** mediante `node-cron`. Esto mantiene el catálogo sincronizado con los cambios en MySQL sin intervención manual.

También se puede disparar manualmente desde el panel de administración o mediante:

```bash
# CLI
npm run index

# API
curl -X POST http://localhost:3000/api/reindex
```

---

## Datos excluidos del repositorio

Los siguientes archivos se generan en runtime y no están versionados:

| Archivo | Razón |
|---|---|
| `.env` | Contiene credenciales de base de datos |
| `data/embeddings.json` | ~165 MB, se genera con `npm run index` |
| `data/*.jsonl` | Datos operacionales (analytics, feedback) |
| `node_modules/` | Dependencias npm |
