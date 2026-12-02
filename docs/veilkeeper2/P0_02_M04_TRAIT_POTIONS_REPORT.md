# P0-02-M.04 next-roll trait potions

Stride, Bolster, Control, Attune, Charm and Enlighten Potions grant +1 to the next roll using their printed trait. The existing private confirmation consumes the owned item and stores its bonus. Ordinary actions, Spellcast requests and group reaction requests read the same native modifier ledger. A different trait leaves the bonus available. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

The native dice claim binds the bonus to the exact roll and prevents another roll from using it. Unrolled previews and notices leave the bonus available. A lost or uncertain dice attempt retains the claimed bonus with that attempt. Historical rolls still use their original terms when the owner drinks another potion.

The focused checks passed 3/3, covering every printed trait, ownership, protection against reuse and changes to historical terms, and an owner-confirmed Control Potion carried through a fixed-dice attack and restart. Final roll terms and two-owner reaction compatibility passed 13/13. The evidence manifest records source and test hashes.

The current implementation allows one pending potion per trait for each character. Repeated same-trait use before the first bonus resolves needs a source ruling. Major potions that last until the next rest and next-damage consumables remain open. The data schema stays the same. Earlier runtimes lack the pending-bonus and claim behavior, so downgrade requires a verified pre-feature snapshot of the paired stores. Populated rollback and live Discord use remain unverified.

M.04 remains open. Continue with weapon-bound next-damage consumables, timed effects, loot, currency and owner-authorized exchanges.
