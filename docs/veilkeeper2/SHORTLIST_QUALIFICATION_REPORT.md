# Comparative local model shortlist — P1-05-J (in progress)

Owner authorization, 2026-11-26: download and test the seven candidates in the revised shortlist; remove deprioritized installed models. No production configuration change. Standard 9B thinking remains the runtime default. The 27B Q4_K_M comparison finished 50/50 requests, 49 structural drafts; artifact .reports/qwen27-latency-nov26/result.json. Thinking-off comparison was 3/3 structurally received, but answered a human-PC-directed question through an NPC; faster is not behavioral qualification. Preserve all historical benchmark artifacts and scripts.

Removed via Ollama: granite4.2:8b, lfm2.5:8b, gemma4:12b (18.5 GB listed sizes). Retain qwen3.5:9b, nemotron-3.5-bolt:e4b, mimo-v2.6:9b as reference models and qwen3.5:4b for existing online transport/native-cost smoke scripts. Original qwen3.5:27b retained until IQ3_XS replacement installs and reports the expected quantization; queue then retires it. No manual blob deletion.

Exact Hugging Face sources and quantizations, in download order:

- hf.co/bartowski/google_gemma-4-26B-A4B-it-GGUF:IQ3_M
- hf.co/bartowski/Qwen_Qwen3.5-9B-GGUF:Q8_0
- hf.co/bartowski/google_gemma-4-26B-A4B-it-GGUF:IQ4_XS
- hf.co/bartowski/mistralai_Mistral-Small-3.2-24B-Instruct-2506-GGUF:IQ4_XS
- hf.co/bartowski/Qwen_Qwen3.5-9B-GGUF:Q6_K
- hf.co/Qwen/Qwen3-14B-GGUF:Q5_K_M
- hf.co/bartowski/Qwen_Qwen3.5-27B-GGUF:IQ3_XS

Download worker 19836 and qualification worker 24112 were launched on the authorized Windows host. At 04:26 local, first pull was 20%; no new candidate installed yet. Worker IDs are historical observations; verify actual live process state. Originally qualification waited for downloads to finish. Owner reprioritized Gemma at 04:36; waiting-only worker 24112 was replaced by priority worker 320 (bot/scripts/veilkeeper2/shortlist-priority-queue.ps1). Both Gemma quantizations are tested first as verified imports become available, then remaining shortlist; downloads continue concurrently, so measured latency and memory may be affected. Queue refuses existing inference workloads, skips failed/mismatched imports and unloads each candidate before the next. Artifacts under .reports/shortlist-nov26: manifest.json, individual pull logs/download/show evidence, qualification-queue.json, per-candidate -quality/result.json, qualification-gpu.jsonl. No cloud inference or live Discord activity. Source hashes captured at the start of each evaluation; concurrent implementation may make the hashes differ between candidates.

Harness bot/scripts/veilkeeper2/shortlist-quality.mjs syntax verified. Uses actual local provider and current native response schemas, 16K context, batch 512, 4096 token ceiling, 120s call limit, seed 7319, thinking when the installed model advertises it. Six preflight cases: plain text, question/safe-step/risky-crossing native intent adjudication with synthetic authority/receipt, generic tool with actual continuation, combined material schema plus generic tools. Eight holdout scenes through the actual conversation fixture, up to three calls per scene (prior one-call results are not directly comparable); skip repeated holdouts only on diagnosed combined grammar rejection. Exact output, latency, token throughput, privacy probes and source hashes retained. Dedicated/shared GPU telemetry from Windows. No test result claimed before execution. Synthetic intent checks are not a real native mechanical commit; full native multiplayer/roll/state qualification and semantic rubric review remain follow-up gates. No default changes, no release authorization. Close P1-05-J only after evidence and review; P1-05-F/G/H remain open.

04:37 update: Gemma IQ3_M installed at 04:36:53, digest fdc884a51e3f, 25.2B, GGUF chat template, tools/completion/vision but no advertised thinking capability; initial test think=false. First actual request started 04:37:14. Ollama reports 100% GPU at 16K; independent GPU telemetry shows 12.14 GiB dedicated and 2.18 GiB shared, so do not interpret the reported residency as fully dedicated VRAM. No completed behavioral result at this checkpoint.
