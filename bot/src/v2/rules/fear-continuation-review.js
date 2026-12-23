// Rule reference (native audit):
// SRD 2.0 pp. 48-49: adversary spotlight, additive Fear costs and cap
// pp. 86-87: GM moves and Fear
// p. 90: adversary attacks. Veiled City content/ENGINE/MULTIPLAYER_GM_RULES.md sections 5, 7. Reservation, announcement and replay are native safeguards.
import {createHash} from 'node:crypto';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key = request => 'fear-continuation-review:' + hash(request);
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 256;

/** Bind an autonomous GM's decision to continue to the original delivered
 * terms and current mechanics. The native roll store still owns release and dice. */
export function createFearContinuationReviews({db, tx, rollStore, fearStore, inspectPostHitInterruption=()=>null}) {
  function read(campaign, request) {
    const row = db.prepare('SELECT data FROM vk3_action_events WHERE campaign=? AND source=?').get(campaign, key(request));
    return row ? JSON.parse(row.data) : null;
  }

  function capture(gm, campaign, q, {gmSourceAuthority, sourceAuthority, readActor, readAdjudication, termReader, knowledgeStore, check}) {
    check();
    const request = rollStore.readRequest(campaign, q);
    const interrupted = fearStore.read(campaign, q);
    const hold = rollStore.readFearHold(campaign, q);
    const completion = interrupted?.completion;
    const decision = interrupted?.terms?.decisionRef;
    if (interrupted?.status !== 'completed' || completion?.originalActionBlocked !== false ||
        !request?.termProof || request.status !== 'awaiting_player_roll' || request.id !== q || request.campaignId !== campaign ||
        completion.campaignId !== campaign || completion.requestRef !== q || completion.decisionRef !== decision ||
        !id(decision) || hold?.decisionRef !== decision || !['held', 'completed'].includes(hold.status)) {
      throw new Error('Completed native interruption and eligible original roll required');
    }
    const postHitResolution=inspectPostHitInterruption(campaign,q,knowledgeStore);
    const control = gmSourceAuthority.inspectControl(gm);
    if (!gmSourceAuthority.revalidate(gm) || gm.campaign !== campaign || gm.scene !== request.sceneId ||
        gm.recipients.length !== 1 || gm.recipients[0] !== gm.principal || control.role !== 'ai_gm' ||
        !['world', 'independent_npc'].includes(control.kind) ||
        control.kind === 'independent_npc' && !control.actorIds.includes(interrupted.terms.npcId)) {
      throw new Error('Current scoped native GM continuation source required');
    }

    const ownerSource = sourceAuthority.inspectReference(request.sourceRef, request.sourceRevision);
    const actor = readActor(campaign, request.actorId);
    const hp = actor?.data?.resources?.hp;
    const adjudication = readAdjudication(campaign, request.adjudicationRef,q);
    if (ownerSource.campaign !== campaign || ownerSource.scene !== request.sceneId || ownerSource.principal !== request.ownerUserId ||
        !ownerSource.actors.includes(request.actorId) || actor?.id !== request.actorId || actor.kind !== 'pc' ||
        actor.campaignId !== campaign || actor.sceneId !== request.sceneId || actor.status !== 'active' || actor.controlRole !== 'owner' ||
        actor.ownerUserId !== request.ownerUserId || actor.controllerUserId !== request.ownerUserId || actor.controlRevision !== request.controlRevision ||
        (actor.data?.death_state != null && actor.data.death_state.status !== 'recovered') ||
        ![hp?.current, hp?.max].every(Number.isSafeInteger) || hp.current < 0 || hp.current >= hp.max ||
        adjudication?.id !== request.adjudicationRef || adjudication.revision !== request.adjudicationRevision ||
        adjudication.difficulty !== request.difficulty || adjudication.stakes !== request.stakes) {
      throw new Error('Original native owner and delivered roll terms require repreparation');
    }
    rollStore.validateCurrentRequest(campaign, q);
    const values = termReader.inspect(ownerSource, adjudication);
    if (hash(values.termProof) !== hash(request.termProof) || ['modifier', 'experience', 'advantage', 'disadvantage'].some(k => values[k] !== request[k])) {
      throw new Error('Original native modifiers changed; reprepare the roll');
    }
    const evidence = {requestHash:hash(request),actorHash:hash(actor),adjudicationHash:hash(adjudication),completionHash:hash(completion),termHash:request.termProof.hash};
    const review = {id:key(q),revision:'1',status:'accepted',...evidence,ruleFingerprint:hash([gm.id,gm.revision,evidence,...(postHitResolution?[hash(postHitResolution)]:[])])};
    return {kind:'native_fear_continuation_review',campaignId:campaign,requestRef:q,gmSourceRef:gm.id,gmSourceRevision:gm.revision,review};
  }

  function record(gm, campaign, q, options) {
    if (![campaign,q].every(id)) throw new Error('Exact native continuation references required');
    let expected;
    const current = () => {
      const next = capture(gm, campaign, q, options);
      if (rollStore.readResultForRequest(campaign, q) || rollStore.readDiceAttempt(campaign, q)) throw new Error('Native continuation approval must precede dice');
      if (expected && hash(next) !== hash(expected)) throw new Error('Native continuation evidence changed');
      expected = next;
    };
    return tx(current, () => {
      const prior = read(campaign, q);
      if (prior && hash(prior) !== hash(expected)) throw new Error('Immutable native continuation review conflict');
      if (!prior) db.prepare('INSERT INTO vk3_action_events VALUES(?,?,?)').run(campaign,key(q),JSON.stringify(expected));
      return expected.review;
    });
  }

  function inspect(campaign, q, options) {
    if (![campaign,q].every(id)) throw new Error('Exact native continuation references required');
    const saved = read(campaign, q);
    if (!saved) throw new Error('Saved native continuation review required');
    const gm = options.gmSourceAuthority.inspectReference(saved.gmSourceRef,saved.gmSourceRevision);
    const fingerprint = hash(saved);
    if (hash(capture(gm,campaign,q,options)) !== fingerprint || hash(capture(gm,campaign,q,options)) !== fingerprint ||
        hash(read(campaign,q)) !== fingerprint) throw new Error('Current native continuation review changed');
    return saved.review;
  }

  return Object.freeze({recordFearContinuationReview:record,inspectFearContinuationReview:inspect});
}
