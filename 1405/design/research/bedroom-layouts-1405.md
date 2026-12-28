# Bedrooms of 1405: size and the way in (27 December 2026)

The owner asked for larger bedrooms and a better way to hide their entrances, and accepted ten features of a good home for this
family. This page records what was measured, which options were tried and why one was built in each home. Tool:
`studies/bedroom_layouts.py` (`--built` measures the tree it stands in, `--check` rebuilds each option from the base commit,
`--draw` writes the plans). Data: `bedroom-layouts-1405.json`. Drawings: `bedroom-layouts/A.svg`, `C.svg`, `D.svg`.

## The rule

**P-bed-door** (soft, `model/bed_door.py`, five parameters in rules-config.json): no bedroom door in view from a dining seat, the
main sofa or just inside the front door. "In view" is the share of the closed leaf that a straight line from a seated person's eye
reaches. A flush door in a panelled wall (type D-quiet in the openings catalogue) passes, and the rule reports it separately as quiet. It is never
reported as unseen. Before the work it had six hits: two doors each in A and C, seen from several places. B has none. D's
bedroom has no door of its own.

## Before and after

| | A before | A built | C before | C built | D before | D built |
|---|---|---|---|---|---|---|
| Couple's room, clear m² | 12.0 | 13.4 | 12.0 | 12.7 | 11.2 | 13.5 (with its wardrobe) |
| Second room, clear m² | 10.1 | 10.1 | 10.1 | 10.1 | - | - |
| Bed seen from the couple's door (max 20%) | 28% | 0% | 26% | 13% | no door | no door |
| Couple's door, most seen from a seat | 99%, ordinary | 5%, ordinary | 91%, ordinary | 73%, quiet | - | - |
| Second door, most seen from a seat | 100%, ordinary | 100%, quiet | 91%, ordinary | 91%, quiet | - | - |
| Couple's room, street-to-yard window line | 0.82 m | none | 0.62 m | 0.62 m | - | - |
| Second room, street-to-yard window line | 0.67 m | 0.67 m | none | none | - | - |
| Glass per floor, couple's room | 0.30 | 0.27 | 0.30 | 0.28 | 0.32 | 0.27 |
| Clear floor of the home, m² | 105.4 | 105.3 | 72.5 | 72.4 | 60.0 | 60.0 |
| Hall, clear m² | 10.7 | 8.8 | 3.1 | 2.3 | - | - |
| New full-height wall / old wall gone, m | - | 2.4 / 1.4 | - | 2.2 / 1.4 | - | 0 / 0 |

D's gain is mostly bookkeeping: the wardrobe's own 0.6 m now counts in the room, as it does in A and C. About 1.0 m² of it is new
open floor (11.2 to 12.2 m² without the wardrobe), the strip that people used to stand in behind the curtain.

C's bed figure holds with the couple's door open at a right angle: its own leaf screens the bed, and stands out into the lobby (D5). With
the bath's door open too, that doorway keeps 0.65 m free past the leaf (0.55 before).

"Bed seen from the couple's door" is the straight-in view only (20 degrees either way). At a slant, with the couple's door left open
(28 December, share of the bed's top seen at eye height past walls and tall pieces): in A no dining seat, no sofa and no spot in the
living room, kitchen or family hall sees the bed (before: up to 50% from a dining seat); just inside the front door it is 0 to 31%
(before 61 to 77%), and the entry's floor sees more than 5% of it from 31% of its area (before 80%). In C no seat sees it; from the
entry at most 47% (before 84%). Shut, the door hides it.

## The options, with what they build

The owner's word on 27 December: "less walls and more implicit design is better". Order of choice: no hard failure and the
wheelchair's way in A, then the door and the bed out of view, then the fewest new walls, then floor area.

| Option | New wall, m | Old wall gone, m | New lattice, m | Doors on the floor | Couple's door seen | Bed seen | Couple's room, m² | Verdict |
|---|---|---|---|---|---|---|---|---|
| A before | - | - | - | 8 | 99% | 28% | 12.0 | |
| A1 lobby, door facing the hall | 2.7 | 1.4 | 0 | 8 | 99% | 17% | 13.7 | door in full view |
| A2 door on the entry's edge, longer lattice | 2.8 | 1.4 | 0.4 | 8 | 0% | 0% | 13.9 | **a large wheelchair can't turn in** |
| A3 closed lobby for both rooms | 1.8 | 0 | 1.9 | 9 | 0% | 28% | 12.0 | hard rule fails; books and shoes lose their place |
| A4 bookcase across the hall | 0 | 0 | 0 | 8 | not measured | not measured | 12.0 | **wheelchair reaches neither bed nor bath** |
| A5 door set back, short wall beside it | 2.8 | 1.4 | 0 | 8 | 5% | 0% | 13.4 | works |
| **A6 the same with a lattice for that wall (built)** | 2.4 | 1.4 | 0.4 | 8 | 5% | 0% | 13.4 | works, less wall |
| C before | - | - | - | 7 | 91% | 26% | 12.0 | |
| **C1 0.45 m lobby (built)** | 2.2 | 1.4 | -0.45 | 7 | 73% | 13% | 12.7 | works |
| C2 longer lattice only | 0 | 0 | 0.9 | 7 | 91% | 26% | 12.0 | bed in view; night way over 8 m |
| C3 closed lobby with the bath | 1.8 | 0 | 0.9 | 8 | 0% | 26% | 12.0 | hard rules fail |
| C4 the door re-hung, no wall | 0 | 0 | 0 | 7 | 91% | 14% | 12.0 | 0.02 m beside the handle |

Without the short lattice beside A's door, four of the table's seats see up to 27% of it (limit 25%), so that piece stays.

**Why A6.** The bedroom's own east wall runs on 1.05 m into the hall and carries the door, so the door faces the side of the entry. The
0.38 m in front of it are part of the entry. Its own street-to-yard line goes (the owner was glad of that view, card
wip-vw-couple-rooms, dated note); the line through the second room stays at 0.67 m. A2 also opened the bath's door to the front
door; at y 4.55 the bath's hall door is out of that view (P-entry-view).

**Why not C4**, which has no new wall: it is the hang the owner turned down on 10 December because a hand has no room beside the
handle. In C1 the same hang has 0.3 m. At a lobby depth of 0.55 m the bath's open leaf would hit the couple's door, so C1 can't go deeper. C2 also
leaves the second door half seen; C3 makes doors swing into each other and blocks the way kept for joining C and D.

**D.** D2 (built): the alcove becomes a fitted wardrobe with four hinged leaves, 2.15 m wide (the rail was 2.0 m). D1: the curtain 0.2 m
further east. Nobody can stand in front of the clothes any more (0.25 m), a hard rule. A wall and a door at the head of the spiral stair
(not drawn): they need a landing strip of 0.85 to 0.9 m, which leaves about 8.6 m², and the 2.0 m bed doesn't fit. The owner
had that wall removed in November (card wip-d-upper-open), and no new wall is wanted now.

**B** stays: its bedroom doors are seen from no seat, and no cheap gain showed up.

## A by wheelchair

`studies/chair_way.py` drives a chair, with its heading, over the built plan with its furniture; every door is shut until the person in
the chair opens it. Sizes are assumptions from memory of ISO 7193 and DIN 18040, to check.

| | Before | A2 | A6, built |
|---|---|---|---|
| Large chair 0.70 x 1.20 m, doors standing open: to the bed, to the bath by the hall | yes, yes | **no**, yes | yes, yes |
| Large chair, doors standing open: from the bed straight on to the bath | no | **no** (never reaches the bed) | no |
| Ordinary chair, doors standing open: from the bed straight on to the bath | yes | yes | yes |
| Ordinary chair 0.65 x 1.05 m opens and shuts the couple's door alone, both sides | no, not from inside | yes | yes |
| Large chair works the couple's door alone | from the hall only: in, but not shut behind, and not out | no | no |
| Large chair works the bath's hall door alone | no: opens it, can't drive through | yes | yes |
| Ordinary chair works the bath's hall door alone | yes | yes | yes |

A large chair still can't go from the bed straight into the bath: it goes round by the hall, before and after. In it the couple's door needs a helper now, where before one could at least get in alone and then not out. The bath's hall
door got better. Neither chair turns right round inside the bedroom, before or after: one backs out. As before, from the bedroom an ordinary
chair can't shut the bed-to-bath door behind it. The washing basket stands in the hall by the books, not in the lobby, where the chair turns.

## The walnut walls

`model/panelling.py` lays them out from the plan: floor to ceiling, boards at most 0.95 m wide, 3 mm joints, one joint line at the door's
head, the door's leaf one of the boards. They take the place of the plaster, so no floor is lost. A: 2.1 m wide, 6.1 m²; C: 1.8 and 1.7 m,
5.2 and 5.0 m². They are in the openings data, on the plan sheets and the design page, and in the 3D builder. Drawing:
`bedroom-layouts/panelling.svg`. A's couple's door is out of view, so it is an ordinary door.

## Cost

No estimate. The project's data prices outside walls (`walls-insulation-iran-1405.md`, 5.2) and flats per m²; nothing prices
panelling, flush doors or a fitted wardrobe. To ask a joiner for: 16.2 m² of walnut-veneered wall including three flush doors, and one wardrobe,
2.15 x 0.6 x 2.4 m.

## The ten features

| Feature | A | B | C | D |
|---|---|---|---|---|
| 1 Layers from front door to bedrooms | yes | yes, by floor | partly: the hall is short | yes, by floor |
| 2 A turn before the bedrooms | yes, for the couple's room | not re-measured; no seat sees its doors | couple's room | the home's own door upstairs |
| 3 No bedroom door in view | couple's: yes; second room: no | yes | no | no bedroom door |
| 4 A quiet door instead | yes, second room | not needed | yes | not needed |
| 5 Bed not the first thing seen | yes from the hall; not from the bath | yes | yes | yes from the landing; open to the spiral |
| 6 Private way to the bath | couple's: yes, own door; second room: through the hall | not re-measured | through the hall | yes, same floor |
| 7 Couple's room 13 to 14.4 m² | 13.4 | unchanged | 12.7, just short | 13.5 with its wardrobe |
| 8 Single room 10 to 11 m² | 10.1 | unchanged | 10.1 | no single room |
| 9 60 cm by the bed, 90 cm by the wardrobe | rules pass | rules pass | rules pass | rules pass |
| 10 Calm bed position | yes: head on the wall between the two windows | unchanged | yes: as A | partly: the head is under the yard window |

## A's bath door

From the couple's own bath door 99% of the bed is seen. That door is inside the couple's suite and nobody else stands there, so it is
accepted as it is. The rule's limit is not loosened.

## What changed in the rules on the way

- A bedroom with its own lobby is one room (`part_of`): to the ways, the window line, the night walk, the empty conduit box and
  the "is this room used" check (`plans.whole_id`, `rules.connect_floor`, `view_through`, `scenarios`, `electrical_place.spare_needed`,
  `lived_in.idle_rooms`).
- Bookcases placed by the completing pass count towards a family's metres of books (`lived_in.books_set`).

- A shallow part of a hall (A's set-back) is as wide as its hall to MV-connect, and its mouth is still judged; S-open-small asks a mark of it as of any small open space: its lattice.
- A lobby door's light switch works the whole bedroom and stands on the bedroom's wall just past the handle.
- A basket shared by two bedrooms stands in no one's own room if a hall or bath has a place, and never where A's chair turns in.

## Left open

- The 3D model is rebuilt after this branch is joined with the model fixes.
- In A's bath a tub and a separate shower no longer fit in the variant with the washer moved to the store; the built bath holds all three, so nothing is lost.
- Prices (above).
- D's heating manifold has five loops instead of four; the services engineer lays them out.
