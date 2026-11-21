import {createHash} from 'node:crypto';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 256;
const key = requestRef => 'gm-attack-decision:' + hash(requestRef);

/** A native GM selects the independent attacker. The delivered owner request
 * supplies the target. Fear, attack legality, defenses and dice remain with
 * their existing controllers. This is an internal authority, not an AI tool. */
export function createGmAttackDecisions({db, tx, rollStore, readAction}) {
  const read = (campaignId, requestRef) => {
    const row = db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaignId, key(requestRef));
    return row ? JSON.parse(row.data) : null;
  };

  function capture(source, input, options) {
    const {gmSourceAuthority, sourceAuthority, readActor, check} = options ?? {};
    if (typeof check !== 'function' || typeof readActor !== 'function' ||
        typeof gmSourceAuthority?.inspectControl !== 'function' || typeof sourceAuthority?.inspectReference !== 'function') {
      throw new TypeError('Native GM and owner authority readers required');
    }
    check();
    const {campaignId, requestRef, npcId} = input;
    if (gmSourceAuthority.revalidate(source) !== true || source.campaign !== campaignId ||
        source.recipients?.length !== 1 || source.recipients[0] !== source.principal || !source.actors.includes(npcId)) {
      throw new Error('Current GM-private attacker frame required');
    }
    const control = gmSourceAuthority.inspectControl(source);
    const npc = readActor(campaignId, npcId);
    if (control.role !== 'ai_gm' || control.kind !== 'independent_npc' || !control.actorIds.includes(npcId) ||
        npc?.id !== npcId || npc.campaignId !== campaignId || npc.sceneId !== source.scene || npc.kind !== 'npc' ||
        npc.status !== 'active' || npc.controllerUserId !== null || npc.ownerUserId != null || npc.controlRole != null ||
        npc.delegationRef != null || npc.proxyAuthorized === true || !id(npc.controlRevision)) {
      throw new Error('Current independent native attacker required');
    }

    const request = rollStore.readRequest(campaignId, requestRef);
    const action = readAction(campaignId, requestRef);
    const notice = request && rollStore.readDelivery(campaignId, request.noticeRef);
    if (request?.id !== requestRef || request.campaignId !== campaignId || request.sceneId !== source.scene ||
        request.status !== 'awaiting_player_roll' || !notice || rollStore.readResultForRequest(campaignId, requestRef) ||
        rollStore.readDiceAttempt(campaignId, requestRef) || action?.kind !== 'ordinary_roll' ||
        action.status !== 'awaiting_player_roll' || action.id !== requestRef || action.campaignId !== campaignId ||
        action.sceneId !== request.sceneId || action.actorId !== request.actorId || action.ownerUserId !== request.ownerUserId ||
        action.sourceRef !== request.sourceRef || action.sourceRevision !== request.sourceRevision) {
      throw new Error('Delivered pending owner action before dice required');
    }
    const ownerSource = sourceAuthority.inspectReference(request.sourceRef, request.sourceRevision);
    const owner = readActor(campaignId, request.actorId);
    if (ownerSource.campaign !== campaignId || ownerSource.scene !== request.sceneId ||
        ownerSource.principal !== request.ownerUserId || !ownerSource.actors.includes(request.actorId) ||
        owner?.id !== request.actorId || owner.campaignId !== campaignId || owner.sceneId !== request.sceneId ||
        owner.kind !== 'pc' || owner.status !== 'active' || owner.controlRole !== 'owner' ||
        owner.ownerUserId !== request.ownerUserId || owner.controllerUserId !== owner.ownerUserId ||
        owner.controlRevision !== request.controlRevision) {
      throw new Error('Current affected owner and original action source required');
    }
    return {
      id: key(requestRef), kind: 'native_gm_attack_decision', status: 'gm_action_ready', issuer: 'native_gm_decision',
      campaignId, sceneId: source.scene, requestRef, npcId, targetActorId: owner.id,
      operation: 'commit_adversary_attack', feature: 'standard_attack', advantage: false, disadvantage: false,
      experienceRef: null, printedFearCost: 0,
      gmSourceRef: source.id, gmSourceRevision: source.revision,
      evidenceHash: hash([request, action, notice, npc.controlRevision, owner.controlRevision])
    };
  }

  function record(source, input, options) {
    if (!input || Object.keys(input).sort().join(',') !== 'campaignId,npcId,requestRef' || !Object.values(input).every(id)) {
      throw new Error('Exact native GM attack decision references required');
    }
    const request = structuredClone(input);
    let decision;
    const current = () => {
      const captured = capture(source, request, options);
      if (decision && hash(captured) !== hash(decision)) throw new Error('Native GM attack evidence changed');
      decision = captured;
    };
    return tx(current, () => {
      const existing = read(request.campaignId, request.requestRef);
      if (existing) {
        if (hash(existing) !== hash(decision)) throw new Error('Immutable native GM attack decision conflict');
        return existing;
      }
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(request.campaignId, decision.id, JSON.stringify(decision));
      return decision;
    });
  }

  function inspect(campaignId, requestRef, options) {
    if (![campaignId, requestRef].every(id)) throw new Error('Exact native GM attack decision references required');
    const decision = read(campaignId, requestRef);
    if (!decision) throw new Error('Saved native GM attack decision required');
    const source = options.gmSourceAuthority.inspectReference(decision.gmSourceRef, decision.gmSourceRevision);
    const input = {campaignId, requestRef, npcId: decision.npcId};
    const fingerprint = hash(decision);
    if (hash(capture(source, input, options)) !== fingerprint || hash(capture(source, input, options)) !== fingerprint ||
        hash(read(campaignId, requestRef)) !== fingerprint) throw new Error('Current immutable native GM attack decision required');
    return decision;
  }

  return Object.freeze({recordGmAttackDecision: record, inspectGmAttackDecision: inspect});
}
