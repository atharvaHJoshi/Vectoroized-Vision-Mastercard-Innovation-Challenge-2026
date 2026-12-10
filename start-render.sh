#!/usr/bin/env bash
set -e

echo "======================================"
echo " SovereignGuard production startup"
echo "======================================"

# Render provides PORT.
PORT="${PORT:-8000}"

# Backend stays internal to the container.
BACKEND_PORT="${SG_PORT:-8001}"

export SG_HOST="127.0.0.1"
export SG_PORT="$BACKEND_PORT"
export SG_SEED="${SG_SEED:-1}"

echo "[1/3] Starting Python backend on ${SG_HOST}:${BACKEND_PORT}..."

python sg.py serve \
    --host 127.0.0.1 \
    --port "$BACKEND_PORT" \
    > /tmp/sovereignguard-backend.log 2>&1 &

BACKEND_PID=$!

echo "[2/3] Waiting for backend..."

for i in $(seq 1 60); do
    if curl -sf "http://127.0.0.1:${BACKEND_PORT}/api/health" > /dev/null 2>&1; then
        echo "Backend is ready."
        break
    fi

    if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
        echo "Backend crashed."
        cat /tmp/sovereignguard-backend.log
        exit 1
    fi

    sleep 1
done

if ! curl -sf "http://127.0.0.1:${BACKEND_PORT}/api/health" > /dev/null 2>&1; then
    echo "Backend failed to become ready."
    cat /tmp/sovereignguard-backend.log
    exit 1
fi

# Next.js rewrites /api/* to this internal backend.
export SG_API_URL="http://127.0.0.1:${BACKEND_PORT}"
export NODE_ENV="production"

echo "[3/3] Starting Next.js frontend on 0.0.0.0:${PORT}..."

cd /app/frontend

exec npx next start \
    -H 0.0.0.0 \
    -p "$PORT"