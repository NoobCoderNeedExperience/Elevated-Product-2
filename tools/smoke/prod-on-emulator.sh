#!/usr/bin/env bash
# Production-mode smoke test of the whole web platform on the Firebase emulators:
# real Firebase Auth ID token, RTDB store, provisioning script, device simulator,
# built website served by the API. Run from backend/ after both builds:
#   npm run build && (cd ../frontend && VITE_AUTH_MODE=firebase npm run build)
#   npx -y firebase-tools@15.39.0 emulators:exec --project demo-elevated \
#     --config ../firebase/firebase.json --only database,auth ../tools/smoke/prod-on-emulator.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/backend"
LOG="$(mktemp -d)"
export NODE_ENV=production STORE=rtdb AUTH_MODE=firebase PORT=8098 FIREBASE_PROJECT_ID=demo-elevated
export SERVE_WEB_DIR="$ROOT/frontend/dist" JOBS_ENABLED=true CORS_ORIGINS=http://localhost:5173
# 1) admin user signs up on the Auth emulator
SIGNUP=$(curl -s -X POST "http://$FIREBASE_AUTH_EMULATOR_HOST/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake" \
  -H 'Content-Type: application/json' -d '{"email":"keeper@example.com","password":"test-pass-123","returnSecureToken":true}')
IDTOKEN=$(echo "$SIGNUP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).idToken))')
# 2) provision tank + device; keep the printed token in a shell variable only
OUT=$(node dist/scripts/provision.js --tank tank-01 --name "Bể thử" --device dev-01 --admin-email keeper@example.com)
DEVTOKEN=$(echo "$OUT" | awk '/DEVICE TOKEN/{getline; print; exit}')
echo "$OUT" | grep -v "$DEVTOKEN"
# 3) start the production server
node dist/src/index.js > "$LOG/server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -sf localhost:8098/api/v1/health >/dev/null && break; sleep 0.5; done
echo "health: $(curl -s localhost:8098/api/v1/health)"
echo "website: $(curl -s localhost:8098/ | grep -o '<title>[^<]*</title>')"
# 4) device sends readings with the simulator
DEVICE_TOKEN="$DEVTOKEN" node "$ROOT"/tools/simulator/simulate.mjs --url http://localhost:8098 --once
DEVICE_TOKEN="$DEVTOKEN" node "$ROOT"/tools/simulator/simulate.mjs --url http://localhost:8098 --once
DEVICE_TOKEN="wrong-token" node "$ROOT"/tools/simulator/simulate.mjs --url http://localhost:8098 --once || true
# 5) signed-in admin reads data; anonymous and dev tokens are refused
echo "me: $(curl -s -H "Authorization: Bearer $IDTOKEN" localhost:8098/api/v1/me)"
echo "latest: $(curl -s -H "Authorization: Bearer $IDTOKEN" localhost:8098/api/v1/tanks/tank-01/latest | head -c 260)"
echo "anon: $(curl -s -o /dev/null -w '%{http_code}' localhost:8098/api/v1/tanks/tank-01/latest)"
echo "dev token in production: $(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer dev:x:x@x' localhost:8098/api/v1/me)"
echo "csv: $(curl -s -H "Authorization: Bearer $IDTOKEN" "localhost:8098/api/v1/tanks/tank-01/export?format=csv" | wc -l) lines"
# 6) assertions
curl -s -H "Authorization: Bearer $IDTOKEN" localhost:8098/api/v1/tanks/tank-01/latest | grep -q '"device_online":true'
[ "$(curl -s -o /dev/null -w '%{http_code}' localhost:8098/api/v1/tanks/tank-01/latest)" = 401 ]
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer dev:x:x@x' localhost:8098/api/v1/me)" = 401 ]
echo "SMOKE OK"
