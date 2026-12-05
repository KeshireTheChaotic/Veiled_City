# P0-02-M.04.077 compound final HP checkpoint — 2026-12-04

SRD 2.0 pp. 50, 53, 65, 74. Reused the existing incoming damage, mandatory Stress, final-HP eligibility, owner death ingress and recovery/Fear controllers. The attacker's existing exact final-HP cause remains authoritative when the defender subsequently marks HP and rolls Accursed. Compulsory Stress is processed without a second final-HP mark or death request. Owner death choices wait for the peer damage receipt, including restart/reconciliation. Original death resolution then resumes the same pending peer attack.

Evidence: .reports/p0-02-m04-compound-death-v2.txt 3/3 (both d4 outcomes); .reports/p0-02-m04-compound-death-regression.txt 72/72. Initial focused run 5/8: two subcases and parent failed because the test ingress retained a closed database after fixture restart. Rebuilt the ingress and reran the affected cases successfully. No production workaround for the fixture error.

Remaining: independent GM world consequence after terminal/unconscious death without reviving a stale owner source, broader attack routes; .077 remains In progress. Peer pre-entropy defensive choice and final-HP voluntary pre-attack payment remain separate blockers. No new item-specific execution controller or house rule. No mixed commit or deployment.
