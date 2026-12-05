// Rule reference (native audit):
// SRD 2.0 p. 49: Help an Ally and advantage/disadvantage. Residual disadvantage with external helper dice is a provisional GM ruling, not explicit SRD 2.0 RAW
// see saved ruling basis below.
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Narrow provisional interpretation of the external-die exception. This is
// neither a model-selectable scalar nor an unrestricted ruling-to-effect bridge.
export const helpDisadvantagePolicy='external-help-minus-disadvantage-v1';
export const helpDisadvantageCall=Object.freeze({
 issue:'Help an Ally with residual Disadvantage',
 reasonKind:'unknown_rule',
 decision:'Add the highest independently rolled helper d6 and subtract the acting player’s residual Disadvantage d6.',
 rationale:'SRD 2.0 separates helper dice from the acting player’s own pool and specifies highest-only Help. The prior SRD explicitly allowed external dice effects to stack with rolled results; the revised text does not explicitly resolve this interaction. Retain both effects provisionally.',
 basis:['Daggerheart SRD 2.0 (2026-08-25), p. 49, Advantage & Disadvantage; Help an Ally','Daggerheart SRD (2025-09-09), Advantage and Disadvantage, external dice-pool effects']
});
export const helpDisadvantageNotice='Temporary GM ruling: add the highest helper d6 and subtract your own Disadvantage d6.';
export function verifyHelpDisadvantageRuling(row,{campaignId,sceneId,sourceRef,sourceRevision,actorId,ownerUserId}){
 return !!row&&row.kind==='native_provisional_ruling'&&row.campaignId===campaignId&&row.sceneId===sceneId&&row.sourceRef===sourceRef&&row.sourceRevision===sourceRevision&&row.actorId===actorId&&row.principal===ownerUserId&&typeof row.sessionId==='string'&&row.sessionId.length>0&&row.id==='ruling:'+hash([campaignId,row.sessionId,sourceRef,sourceRevision,actorId,helpDisadvantageCall.issue])&&hash(row.recipientIds)===hash([ownerUserId])&&row.status==='provisional'&&row.postSessionStatus==='pending_reconciliation'&&row.origin==='native_ai_gm'&&row.effectAuthority===false&&row.canonAuthority===false&&row.consentAuthority===false&&Object.entries(helpDisadvantageCall).every(([k,v])=>hash(row[k])===hash(v));
}
export function helpRulingStackKey(planRef,ruling){return 'owner-help:'+planRef+(ruling?':'+helpDisadvantagePolicy:'');}
