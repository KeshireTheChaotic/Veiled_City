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

## Primary provider selection — owner direction 2026-11-25

The subsequent owner request makes Gemini the primary model. `model-config.json` now selects Gemini 3.8 Flash, LOW thinking, 4096 output tokens and a 60-second deadline per call. Ollama retains the existing 27B thinking configuration as an explicit alternative, and all local qualification scripts retain their existing local endpoints. Native startup automatically loads only GEMINI_API_KEY from the existing private Windows key file when no environment key is supplied; VK2_GEMINI_ENV_FILE can select a different file. Other values in that file are ignored. No implicit remote fallback and no credential printing. The cloud data-use acknowledgement guard now checks the actual selected provider, including the default, and is bypassed only when inference is disabled or another provider is selected. No live startup or credentialed network request performed; account authentication and free-tier availability remain unverified. Prior statements about the unchanged default describe the initial adapter checkpoint only. No migration, deployment, or live campaign transmission.
Validation of primary selection: 51/51 deterministic provider, startup, private imports, guild lease, resume and snapshot tests passed (6.05s). Local test fixtures explicitly select Ollama. Existing local behavioral qualification standard is retained for local comparisons; Gemini behavioral acceptance remains open.

## Local primary restored — 2026-11-25
Owner directed restoration after HTTP 429 during comparative Flash-Lite qualification. Ollama qwen3.5:9b thinking is primary with 4096 output tokens and 90000ms call timeout. Gemini retained as explicit capped alternative; no automatic remote fallback or further cloud requests. Prior primary-selection section is historical. Provider regression tests 13/13 passed. No live deployment.
