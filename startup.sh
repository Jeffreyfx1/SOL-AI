#!/bin/sh
set -e
cd /workspace
if curl -sf -o /dev/null --max-time 1 http://127.0.0.1:8080/; then
  exit 0
fi
# Public hosts only. Better Auth reads this on each sign-up. No passwords here.
if [ -z "$BETTER_AUTH_TRUSTED_ORIGINS" ]; then
  export BETTER_AUTH_TRUSTED_ORIGINS="https://preview.grok.mil,https://preview.grok.genai.mil,https://preview.grokgsac.com,https://*.onrender.com"
fi
npm run dev > /tmp/solai-dev.log 2>&1 &
exit 0
