# P0-02-M.04 carried gold and transmutation

The native wallet reads verified gold from the owner's structured character sheet. Ten handfuls roll into a bag and ten bags roll into a chest. The wallet enforces the carried maximum of one chest plus nine bags and nine handfuls. Coin tracking and off-character storage remain open. [Daggerheart SRD 2.0](https://www.daggerheart.com/srd/)

Midas Flask uses the existing generic equipment proposal and exact private owner confirmation. The owner selects a structured mundane item from their own inventory. The same transaction removes one flask and one item unit, saves a one-handful credit, and advances the native inventory and wallet. The canonical owner snapshot and character export read the resulting total. Imported sheets without a verified balance cannot settle a gold transaction.

The controlled test confirmed two transmutations, conversion from 99 handfuls to one chest, exact replay after restart, and a current balance in the character export. Another player's interaction left the wallet and inventory intact. A magical item and a mundane record with additional active state were excluded from the offer. Boundary tests covered denomination rollover, capacity and missing funds. The gold and export-format checks passed 9/9 on the final changes. The broader canonical actor and export regression run passed 43/43.

The existing action database schema is unchanged. The original sheet remains the verified baseline, so runtime-only downgrade would omit wallet credits. Preserve the new runtime or restore a verified pre-feature snapshot of the paired stores. Populated downgrade and live Discord remain unverified.

M.04 remains open. Next tie gold awards and purchases to exact settled world and owner sources, then qualify loot transfers and the remaining item effects.
