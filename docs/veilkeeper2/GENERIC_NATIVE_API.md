# Generic native interface

The rebuild exposes exactly four AI-callable capabilities. Concrete rules, authoring policies and calculations stay behind these ports; no move, roll, NPC speech, alliance, environment, damage, Fear or canon tool is individually exposed.

```ts
context_read({ topic: string, focus?: string, cursor?: string })
action_propose({
  source_ref: string, actor_ref: string,
  action: { kind: string, parameters: Record<string, unknown> },
  expected_revision?: string, reason?: string
})
state_inspect({ receipt_ref: string })
knowledge_propose({
  source_ref: string,
  kind: 'testimony' | 'observation' | 'identity' | 'memory' | 'fact'
      | 'canon_proposal' | 'goal' | 'belief' | 'relationship',
  claim: string, subject_ref?: string, evidence_refs?: string[],
  record?: {
    key: string, expected_revision?: string,
    status?: 'active' | 'retracted',
    attributes: Record<string, unknown>
  }
})
```

Requests are closed and bounded. Native state supplies the principal, campaign, scene, control revision, recipients, authority, provenance, disclosure and trace identity. A reference is a claim to resolve, never a grant. No model may supply trusted scope or a successful effect. The optional record attributes are closed by the selected native record kind; they are not a general state patch.

`context_read` retrieves only entitled source closure before body reads. Actions and read-only targets have native discovery projections. Knowledge lookup is optional. In an independent GM world-authoring session only, knowledge focus `world:index` returns the native identity/protected-name scope and current world record references/revisions; a record reference retrieves its private view. This context cannot enter audience inference. World-index cursors are issued by native policy and bind the issuer, source epoch and exact catalog snapshot; other contexts refuse unsupported cursors. Index pages contain at most64 compact metadata entries. Native collision checks still inspect the complete catalog.

`action_propose` uses code-owned versioned validators and current actor authority. Unknown operations are refused. Preparation, owner choice, delivered stakes, actual native dice, costs and committed effects are distinct. Actorless GM world-knowledge frames grant no action rights. No SQL, arbitrary field patch, fabricated dice or permission to control a PC is available.

Targeted feature adjudications retain native target identity beside card/trait identity. Actual feature use must match the target reference, actor, observer, native targeting receipt/revision and scene opening; matching visible labels, Difficulty or stakes cannot authorize substitution. Card/trait inspection remains separate from current target inspection. Metadata reads grant no effects. Old untargeted terms remain readable but require cancellation/repreparation before targeted use.

`state_inspect` is read-only and returns only a source/audience-authorized receipt view. It does not roll, spend, mutate or disclose private world records. World knowledge uses its separate entitled context projection.

Plain `knowledge_propose` suggestions remain private proposals; testimony and repetition never establish external truth or canon. Player-facing inference cannot use record to establish world data. Protected canon keeps its existing independent administration and review authority.

Optional record permits independent native GM world authoring through the same capability. Current ordinary kinds and closed attributes:

| Kind | Attributes | Native boundary |
| --- | --- | --- |
| identity | type (npc/location), name, parent_ref | Complete native identity and protected-name reservations; unique id/name and existing parent. No actor registration, map access, powers or custody. |
| relationship | target_ref, type | Directional independent NPC connection; no PC/proxy endpoints, reciprocal consent, scores or mechanical bonus. |
| goal | empty object | Existing independent NPC; private GM world intent, without automatic NPC knowledge. |
| observation | empty object | Existing ordinary world subject; no invented PC/proxy action, rule result or disclosed knowledge. |

Records use existing versioned knowledge history. New identity records are explicitly provisional and carry no promotion authority; merely recording their evidence does not pass a weighted durability/canon gate. Expected revision protects corrections; epistemic kind, subject and relationship endpoint cannot be replaced through correction. Identity correction cannot move an actor or change entity kind. Retraction keeps history and reserves identity continuity. A native world source establishes only eligible ordinary fiction; belief, protected fact/canon, mechanical outcomes and disclosure need their separate evidence. These records default GM-private with no actor-known or publication authority, even when their text concerns an NPC's own goal. A relationship type ally is directional data, not proof of a mutual alliance for a rule.

The native backend can schedule one private world-authoring pass on a committed scene opening when a complete native world-scope reader is supplied. Its durable claim prevents replay after concurrent calls/restart; accepted knowledge survives a later writer failure. Private planning and audience writing share bounded provider/tool transport, while retaining distinct context grants and unpublishable private-plan handles. The launcher's complete production identity/name index, protected-proposition conflict reconciliation, NPC identity materialization, actor observation/disclosure bridge and complete mechanical-consumer integration remain open gates. These structural record checks are not a universal semantic proof that arbitrary prose cannot contradict a protected proposition.

Native-only metadata snapshots now feed a shared defensive calculation: Local Mesh checks reciprocal independent NPC ally facts against actual bound profiles, control and pairwise range. Records themselves grant no effect. This is an internal reader, not another AI capability. Snapshot completeness covers the ordinary-world authority's records; imported/canonical relationship reconciliation and production gameplay adoption remain open. See R3_LOCAL_MESH_INPUTS_REPORT.md.

Ordinary conversation requires no tool or world-authoring pass. Its audience-scoped writer still normally uses one inference. No universal semantic guarantee or live release qualification is claimed from these interfaces. See current phase reports and R3_GATE_STATUS.json for actual integration and parity holds.
