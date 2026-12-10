# ============================================================
# SovereignGuard — production container
# Next.js frontend + Python backend
# ============================================================

FROM python:3.11-slim-bookworm

LABEL org.opencontainers.image.title="SovereignGuard" \
      org.opencontainers.image.description="AI Red Team / Blue Team payment-security laboratory" \
      org.opencontainers.image.licenses="MIT"

# ------------------------------------------------------------
# Environment
# ------------------------------------------------------------

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    NODE_ENV=production \
    SG_HOST=127.0.0.1 \
    SG_PORT=8001 \
    SG_SEED=1 \
    SG_API_URL=http://127.0.0.1:8001

WORKDIR /app

# ------------------------------------------------------------
# System dependencies
# ------------------------------------------------------------

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        nodejs \
        npm \
        curl \
    && rm -rf /var/lib/apt/lists/*

# ------------------------------------------------------------
# Python dependencies
# ------------------------------------------------------------

COPY requirements.txt ./

RUN pip install --no-cache-dir -r requirements.txt

# ------------------------------------------------------------
# SovereignGuard backend
# ------------------------------------------------------------

COPY sovereignguard/ ./sovereignguard/
COPY experiments/ ./experiments/
COPY data/attack_taxonomy.json ./data/attack_taxonomy.json
COPY sg.py README.md LICENSE ./

# ------------------------------------------------------------
# Next.js frontend
# ------------------------------------------------------------

COPY frontend/package.json ./frontend/package.json
COPY frontend/package-lock.json ./frontend/package-lock.json
COPY frontend/next.config.js ./frontend/next.config.js
COPY frontend/pages/ ./frontend/pages/
COPY frontend/components/ ./frontend/components/
COPY frontend/lib/ ./frontend/lib/
COPY frontend/styles/ ./frontend/styles/
COPY frontend/views/ ./frontend/views/

# ------------------------------------------------------------
# Install + build frontend
# ------------------------------------------------------------

WORKDIR /app/frontend

RUN npm ci

RUN npm run build

# ------------------------------------------------------------
# Application directories
# ------------------------------------------------------------

WORKDIR /app

RUN mkdir -p \
    /var/lib/sovereignguard \
    /app/data/synthetic \
    /app/data/attacks \
    /app/data/evaluation \
    /app/models \
    /app/experiments/results

# ------------------------------------------------------------
# Non-root user
# ------------------------------------------------------------

RUN useradd \
        --create-home \
        --shell /usr/sbin/nologin \
        sg \
    && chown -R sg:sg /app /var/lib/sovereignguard

# ------------------------------------------------------------
# Runtime user
# ------------------------------------------------------------

USER sg

# ------------------------------------------------------------
# Backend verification
# ------------------------------------------------------------

RUN python -c "from sovereignguard import taxonomy; taxonomy.validate(); \
import sovereignguard.pipeline; print('SovereignGuard import + taxonomy OK')"

# ------------------------------------------------------------
# Render public port
# ------------------------------------------------------------

EXPOSE 8000

# ------------------------------------------------------------
# Startup script
# ------------------------------------------------------------

COPY --chown=sg:sg start-render.sh /app/start-render.sh

RUN chmod +x /app/start-render.sh

ENTRYPOINT ["/app/start-render.sh"]