// Rule reference (native audit):
// SRD 2.0 pp. 48-49: adversary spotlight, additive Fear costs and cap
// pp. 86-87: GM moves and Fear
// p. 90: adversary attacks. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 5, 7. Reservation, announcement and replay are native safeguards.
import {createHash} from 'node:crypto';
import {ownerAudience,actingOwnerAudience} from './shared-owner-audience.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 256;
const key = requestRef => 'gm-attack-decision:' + hash(requestRef);
const passKey = requestRef => 'gm-roll-pass:' + hash(requestRef);

/** One free GM attack per player roll: the reference is derived from the roll alone. */
export const rollMoveAttackRef = (campaignId, rollRequestRef) => 'npc-spotlight-attack:' + hash(['roll-move', campaignId, rollRequestRef]);

/** A native GM selects the independent attacker. The delivered owner request
 * supplies the target. Fear, attack legality, defenses and dice remain with
 * their existing controllers. This is an internal authority, not an AI tool. */
export function createGmAttackDecisions({db, tx, rollStore, readAction, readFeatureUseBinding, readOwnerActionPlan=()=>null, readOwnerActionPredecessor=()=>null}) {
  const read = (campaignId, requestRef) => {
    const row = db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaignId, key(requestRef));
    return row ? JSON.parse(row.data) : null;
  };

  const readPass=(c,q)=>{
    const row=db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c,passKey(q));
    return row?JSON.parse(row.data):null;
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

    const anchor = readSpotlightAnchor(campaignId, requestRef);
    if (anchor) return spotlightDecision(source, anchor, npc, options);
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

  // P1-02-D: an independent NPC spotlight attack outside any owner roll. The
  // anchor stands where the pending owner request stands for an interruption:
  // it names the affected owner and their delivered private source. It never
  // holds, resumes or replaces an owner action.
  const anchorKey = requestRef => 'npc-spotlight-anchor:' + hash(requestRef);
  function readSpotlightAnchor(c, q) {
    const row = db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(c, anchorKey(q));
    const anchor = row ? JSON.parse(row.data) : null;
    if (anchor && (anchor.kind !== 'native_npc_spotlight_attack' || anchor.id !== q || anchor.campaignId !== c || anchor.status !== 'npc_spotlight' || anchor.rollRef !== null)) throw new Error('Native spotlight attack anchor requires reconciliation');
    return anchor;
  }
  // Owner ruling 2026-12-18 (pop-up combat): the attacked PC is the acting owner's PC, which may act
  // from a shared party channel. The defense controls stay owner-only.
  function spotlightOwner(anchor, options) {
    const {sourceAuthority, readActor} = options;
    const owner = sourceAuthority.inspectReference(anchor.sourceRef, anchor.sourceRevision), actor = readActor(anchor.campaignId, anchor.actorId);
    if (owner.campaign !== anchor.campaignId || owner.scene !== anchor.sceneId || owner.principal !== anchor.ownerUserId || !owner.actors.includes(anchor.actorId) ||
        !actingOwnerAudience(owner.recipients, owner.principal) || actor?.kind !== 'pc' || actor.status !== 'active' ||
        actor.sceneId !== anchor.sceneId || actor.controlRole !== 'owner' || actor.ownerUserId !== anchor.ownerUserId ||
        actor.controllerUserId !== actor.ownerUserId || actor.controlRevision !== anchor.controlRevision) {
      throw new Error('Current affected owner for NPC spotlight required');
    }
    return actor;
  }
  function spotlightDecision(source, anchor, npc, options) {
    if (anchor.sceneId !== source.scene || anchor.npcId !== npc.id) throw new Error('Current spotlight attacker required');
    const owner = spotlightOwner(anchor, options);
    return {
      id: key(anchor.id), kind: 'native_gm_attack_decision', status: 'gm_action_ready', issuer: 'native_gm_decision',
      campaignId: anchor.campaignId, sceneId: source.scene, requestRef: anchor.id, npcId: npc.id, targetActorId: owner.id,
      operation: 'commit_adversary_attack', feature: 'standard_attack', advantage: false, disadvantage: false,
      experienceRef: null, printedFearCost: 0, gmSourceRef: source.id, gmSourceRevision: source.revision,
      evidenceHash: hash([anchor, npc.controlRevision, owner.controlRevision])
    };
  }
  // Anchor and GM decision commit together. The decision capture still checks
  // the current GM frame, attacker and private owner source.
  function recordSpotlightAttack(source, input, options, preview = false) {
    // SRD 2.0 pp. 48-49, 86-87: a failed roll or a roll with Fear gives the GM a move without spending Fear.
    // rollMoveRef names that roll; only a roll that owed the GM a consequence qualifies, for one attack.
    // narrationRef is the narration the attack follows; the spotlight passes the one just delivered for that roll.
    const {rollMoveRef, narrationRef, narrationRevision, ...base} = input ?? {}, free = rollMoveRef !== undefined;
    if (free && (![rollMoveRef, narrationRef, narrationRevision].every(id) || input.requestRef !== rollMoveAttackRef(input.campaignId, rollMoveRef))) throw new Error('Exact GM move from a player roll required');
    if (!input || Object.keys(base).sort().join(',') !== 'actorId,campaignId,npcId,requestRef,sourceRef,sourceRevision' || !Object.values(input).every(id) || !input.requestRef.startsWith('npc-spotlight-attack:')) {
      throw new Error('Exact native spotlight attack references required');
    }
    const {campaignId: c, requestRef: q} = input, owner = options.readActor(c, input.actorId);
    const anchor = {id: q, kind: 'native_npc_spotlight_attack', status: 'npc_spotlight', rollRef: null, campaignId: c, sceneId: source.scene, actorId: input.actorId,
      ownerUserId: owner?.ownerUserId, controlRevision: owner?.controlRevision, npcId: input.npcId, sourceRef: input.sourceRef, sourceRevision: input.sourceRevision, ...(free ? {rollMoveRef, narrationRef, narrationRevision} : {})};
    let decision;
    const current = () => {
      options.check();spotlightOwner(anchor, options);
      if (free) {
        const action = readAction(c, rollMoveRef), told = options.sourceAuthority.inspectReference(narrationRef, narrationRevision);
        if (told.campaign !== c || told.scene !== anchor.sceneId || told.principal !== anchor.ownerUserId || !told.actors.includes(anchor.actorId)) throw new Error('Current narration to this player required');
        if (action?.status !== 'resolved' || !action.gmConsequenceRef || action.actorId !== anchor.actorId || action.sceneId !== anchor.sceneId) throw new Error('GM consequence of this player roll required');
      }
      const npc = options.readActor(c, input.npcId), control = options.gmSourceAuthority.inspectControl(source);
      if (options.gmSourceAuthority.revalidate(source) !== true || source.campaign !== c || control.role !== 'ai_gm' || control.kind !== 'independent_npc' || !control.actorIds.includes(input.npcId) ||
          npc?.kind !== 'npc' || npc.status !== 'active' || npc.controllerUserId !== null || npc.sceneId !== source.scene) throw new Error('Current independent spotlight attacker required');
      const next = spotlightDecision(source, anchor, npc, options);
      if (decision && hash(next) !== hash(decision)) throw new Error('Native spotlight attack evidence changed');
      decision = next;
    };
    return tx(current, () => {
      const prior = readSpotlightAnchor(c, q);
      if (prior) { if (hash(prior) !== hash(anchor) || hash(read(c, q)) !== hash(decision)) throw new Error('Immutable native spotlight attack conflict'); return {anchor: prior, decision}; }
      if (preview) return {anchor, decision};
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c, anchorKey(q), JSON.stringify(anchor));
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c, decision.id, JSON.stringify(decision));
      return {anchor, decision};
    });
  }

  function record(source, input, options) {
    if (!input || Object.keys(input).sort().join(',') !== 'campaignId,npcId,requestRef' || !Object.values(input).every(id)) {
      throw new Error('Exact native GM attack decision references required');
    }
    const request = structuredClone(input);
    let decision;
    const current = () => {
      if(readPass(request.campaignId,request.requestRef))throw new Error('Native pre-roll arbitration already passed');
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

  // A pass is independent AI-GM arbitration of the delivered request, not
  // permission supplied by the owner or a model-selected number. It excludes
  // competing attacks and does not resolve any mechanical effects.
  function capturePass(source,c,q,options,savedPass=null){
    const {gmSourceAuthority,sourceAuthority,readActor,check}=options??{};
    if(typeof check!=='function'||typeof readActor!=='function'||typeof readFeatureUseBinding!=='function'||typeof gmSourceAuthority?.inspectControl!=='function'||typeof sourceAuthority?.inspectReference!=='function')throw new TypeError('Native independent roll arbitration readers required');
    check();
    // Recheck an existing ordinary pass against its immutable origin and
    // current owner proof. Never issue a new pass from a recorded frame.
    const plan=savedPass&&readOwnerActionPlan(c,savedPass.sourceRef);
    if(plan?.input.effect.kind==='ordinary'&&plan.prospectiveRequest.id===q){
      const origin=gmSourceAuthority.inspectRecordedOrigin(savedPass.gmSourceRef,savedPass.gmSourceRevision);
      if(origin.campaignId!==c||origin.sceneId!==savedPass.sceneId||origin.role!=='ai_gm'||origin.actorIds.length)throw Error('Recorded world pass required');
      source={scene:origin.sceneId,id:origin.sourceRef,revision:origin.sourceRevision};
    }else{
      if(savedPass)source=gmSourceAuthority.inspectReference(savedPass.gmSourceRef,savedPass.gmSourceRevision);
      if(gmSourceAuthority.revalidate(source)!==true||source.campaign!==c||source.recipients?.length!==1||source.recipients[0]!==source.principal||source.actors?.length!==0)throw new Error('Current GM-private world frame required for pre-roll arbitration');
      const control=gmSourceAuthority.inspectControl(source);
      if(control.role!=='ai_gm'||control.kind!=='world'||control.actorIds.length!==0)throw new Error('Independent native GM world frame required');
    }
    const request=rollStore.readRequest(c,q),action=readAction(c,q),notice=request&&rollStore.readDelivery(c,request.noticeRef),binding=readFeatureUseBinding(c,q),hold=rollStore.readFearHold(c,q);
    if(!request||request.campaignId!==c||request.sceneId!==source.scene||request.status!=='awaiting_player_roll'||notice?.status!=='delivered'||notice.requestRef!==q||notice.termHash!==request.termProof?.hash||!request.termProof||action?.kind!=='ordinary_roll'||action.status!=='awaiting_player_roll'||action.actorId!==request.actorId||action.sourceRef!==request.sourceRef||action.sourceRevision!==request.sourceRevision||binding?.requestRef!==q||binding.sourceRef!==request.sourceRef||binding.sourceRevision!==request.sourceRevision||binding.actorId!==request.actorId||binding.ownerUserId!==request.ownerUserId)throw new Error('Delivered current feature roll before native arbitration required');
    if(hold&&!['cancelled','completed'].includes(hold.status)||!hold&&read(c,q))throw new Error('Pending native Fear arbitration blocks the owner roll');
    const owner=sourceAuthority.inspectReference(request.sourceRef,request.sourceRevision),actor=readActor(c,request.actorId);
    if(owner.campaign!==c||owner.scene!==source.scene||owner.principal!==request.ownerUserId||!owner.actors.includes(request.actorId)||!ownerAudience(owner.recipients,owner.principal,readOwnerActionPlan(c,owner.id),q,readOwnerActionPredecessor(c,q))||actor?.kind!=='pc'||actor.status!=='active'||actor.ownerUserId!==owner.principal||actor.controllerUserId!==owner.principal||actor.controlRole!=='owner'||actor.controlRevision!==request.controlRevision||actor.sceneId!==source.scene)throw new Error('Current native owner scope required for GM arbitration');
    return {id:passKey(q),kind:'native_gm_roll_pass',status:'ready',campaignId:c,sceneId:source.scene,requestRef:q,sourceRef:request.sourceRef,sourceRevision:request.sourceRevision,termHash:request.termProof.hash,bindingHash:hash(binding),gmSourceRef:source.id,gmSourceRevision:source.revision,evidenceHash:hash([request,action,notice,hold,actor.controlRevision])};
  }
  function recordGmRollPass(source,input,options){
    if(!input||Object.keys(input).sort().join(',')!=='campaignId,requestRef'||!Object.values(input).every(id))throw new Error('Exact native pre-roll pass references required');
    const {campaignId:c,requestRef:q}=input;let saved;
    const current=()=>{
      if(rollStore.readDiceAttempt(c,q)||rollStore.readResultForRequest(c,q))throw new Error('GM arbitration must precede native entropy');
      const next=capturePass(source,c,q,options);
      if(saved&&hash(next)!==hash(saved))throw new Error('Native pre-roll pass evidence changed');saved=next;
    };
    return tx(current,()=>{
      const prior=readPass(c,q);if(prior){if(hash(prior)!==hash(saved))throw new Error('Immutable native pre-roll pass conflict');return prior;}
      db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(c,saved.id,JSON.stringify(saved));return saved;
    });
  }
  function inspectGmRollPass(c,q,options){
    const prior=readPass(c,q);if(!prior)throw new Error('Saved native GM roll arbitration required');
    if(hash(capturePass(null,c,q,options,prior))!==hash(prior)||hash(readPass(c,q))!==hash(prior))throw new Error('Current immutable native GM roll arbitration required');
    return prior;
  }
  function preview(source,input,options){
    if(!input||Object.keys(input).sort().join(',')!=='campaignId,npcId,requestRef'||!Object.values(input).every(id))throw new Error('Exact native GM attack decision references required');
    if(readPass(input.campaignId,input.requestRef)||read(input.campaignId,input.requestRef)||rollStore.readFearHold(input.campaignId,input.requestRef))throw new Error('Existing pre-roll arbitration requires its saved route');
    const decision=capture(source,input,options);
    if(hash(capture(source,input,options))!==hash(decision))throw new Error('Native GM attack evidence changed');
    return decision;
  }
  return Object.freeze({previewGmAttackDecision:preview,recordGmAttackDecision:record,inspectGmAttackDecision:inspect,recordGmRollPass,inspectGmRollPass,recordNpcSpotlightAttack:recordSpotlightAttack,previewNpcSpotlightAttack:(source,input,options)=>recordSpotlightAttack(source,input,options,true),readNpcSpotlightAnchor:readSpotlightAnchor});
}
