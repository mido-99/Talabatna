---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# Surface brief: Talabatna app (Cart, Add, card detail, settings)

Mode: Operate. Android phone, Arabic RTL, one-handed, store daylight and home evening.

## Direction contract
THESIS: The cart is stitched cloth. Each category is a saturated appliqué field, each item a stitched white patch, and a bought item is sewn down. It refuses the grey checklist with one blue accent.
OWN-WORLD: Cairo tentmaker appliqué. Indigo #1c2a5e header with a red/saffron diamond border band, madder red #b3261e for active and primary state, saffron #e8a317 for the finish action, category fields in full-strength green #1f7a4d, blue #2f6fd6 and other khayamiya hues, white patches with a dashed running-stitch inset in the field colour. Recognisable with text removed from the dashed stitch, the diamond band and the saturated fields. Cairo type (500, 700, 900).
STORY: A family member sees at a glance what is wanted, grouped by colour. The shopper swipes a patch to sew it down and taps خلصت الشراء. Someone at home taps أضف and sees a green تم الإضافة confirmation.
FIRST VIEWPORT: Cart page. Indigo header 112px with السلة at the start edge and the gear at the top-left, the diamond band under it, then colored category fields holding 68px patches (emoji 34px, name 20px, quantity chip), the saffron خلصت الشراء button above bottom tabs [السلة | أضف]. The primary action is the swipe on a patch and the finish button.
FORM: Appliqué field and patch, assigned at position 4 of the grounded list, seed:3ce4ec612a27bc23. Standard controls stay standard: bottom tabs, buttons, text input, switches.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Raises
- From Gate board: a newly added entry stays lit (saffron ring) until the shopper's screen has shown it.
- From Mascot catalog: emoji big, quantity on a chip, readable by children.

Swipe a patch toward a side set to bought: it dims, a stitch line crosses it, and it slides to the bottom of its field. Each side's action (bought, later, remove or nothing) is chosen per phone. Motion 120-160ms ease-out, no bounce.
Swipe a patch to bought: it dims, a stitch line crosses it, and it slides to the bottom of its field. Motion 120-160ms ease-out, no bounce.

## Unresolved
Add-page layout, settings rows, dark theme mapping, card-detail sheet.
