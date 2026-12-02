# P0-02-M.04 weapon damage consumables

Grindletooth Venom, Improved Grindletooth Venom and Redthorn Saliva apply to an owned equipped physical weapon and add a d6, d8 or d12 respectively. Mythic Dust adds a d12 to an owned equipped magic weapon. The existing private owner confirmation shows the weapon and die, consumes one item, and binds the effect to that exact weapon. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

An attack miss draws no damage dice and leaves the coating on the weapon. A successful attack claims the coating before rolling damage. The added die contributes to the critical maximum and goes through the same typed damage mitigation as the weapon. The damage receipt records the added face and source. Settlement consumes the coating and updates the target together. A failed settlement retains the damage claim and holds the coating against a second draw.

The final focused checks passed 5/5 and the damage, mitigation and equipment regression suite passed 16/16. The first coating run exposed a discovery gap for structured weapons without slot metadata. Discovery now uses the existing equipped-weapon qualification and exact owned ID. The final tests covered the four printed rules, exact-weapon and damage-type selection, a retained coating on a miss, critical damage, and stored receipt readback after restart.

The ledger currently supports one coating per weapon. Simultaneous coatings on the same weapon need source qualification. No schema change was required. Keep the coating-aware runtime for campaigns with pending coatings or older runtimes can omit their effects. Downgrade requires a verified pre-feature snapshot of the paired stores. Populated rollback and live Discord remain unverified.

M.04 remains open. Continue with typed loot and currency receipts and owner-authorized exchanges. Time-limited item effects and other consumable timing rules remain open.
