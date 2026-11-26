# Gemini Developer API — explicit comparative qualification backend

Owner requested Gemini free-tier setup on 2026-11-25. Provider implementation is separate from Ollama and OpenAI; production model-config.json is unchanged. Supports gemini-3.8-flash and gemini-3.5-flash-lite, explicit model selection, LOW thinking by default, 4096 maximum output tokens, 60-second request timeout, native generic function declarations, exact tool continuation and private thought-signature preservation, structured semantic narration, usage accounting and sanitized failures. No automatic retries, provider fallback, external grounding or model-directed network requests. Native mechanics, audience scope and publication validation remain authoritative. Runtime request cap is 1–100, default 10, per process, not a guarantee of free-tier quota or cost. The synthetic harness further caps requests at 20 and stops on authentication, schema, model availability and quota HTTP errors.

Files: bot/src/v2/gemini-provider.js, bot/src/v2/native-start.js, bot/scripts/veilkeeper2/gemini-quality.mjs, bot/tests/veilkeeper2/r1-gemini-provider.test.mjs. Deterministic provider/continuation/cap/live guard tests 5/5, npm run check passed before the final live-start guard; final guard and scripts syntax checked. These are transport contract tests, not actual GM behavioral acceptance.

Credential supplied by owner stored outside Git, in the current Windows user's LocalAppData Veilkeeper/Secrets/gemini.env. Parent directory restricted to current user and SYSTEM; credential is plaintext, not a vault. Never print the file, include its contents in reports or commit it. Rotate the key because it was shared in conversation. Credentialed API preflight was blocked by the desktop tool; actual account authentication, available models, schema/function-call combination, billing tier, quotas, latency and narrative quality are NOT verified. No live Discord login, no campaign content sent. Google may use free-tier content to improve products; synthetic fixtures only until separately authorized and terms reviewed.

Run from bot in PowerShell after ensuring the project is free tier:

```powershell
$env:VK2_CONVERSATION_EVAL='1'
$env:VK2_MAX_TURNS='8'
node --env-file="$env:LOCALAPPDATA\Veilkeeper\Secrets\gemini.env" scripts/veilkeeper2/gemini-quality.mjs gemini-flash-holdout gemini-3.8-flash LOW
```

For Flash-Lite use a distinct label and gemini-3.5-flash-lite. Optional final argument: comma-separated holdout case IDs. Results in rebuild/.reports/gemini-conversation-<label>/result.json. Use fresh labels. Remote native startup is separately explicit (VK2_PROVIDER=gemini, VK2_MODEL, VK2_GEMINI_THINKING_LEVEL, VK2_MAX_TURNS, VK2_GEMINI_ALLOW_LIVE=1 after data-use review); do not enable live play as part of qualification. Default local backend is unchanged. No remote fallback. P1-05 remains open; next actual synthetic holdout, then native movement, risky movement, tool continuation and multiplayer benchmark on qualified model. 
