# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Decided in the design session (see `scratch/spec/v1.md`): Vite, React 19, TypeScript, Tailwind v4, an installable PWA used on Android phones, deployed on Vercel with a Render Postgres behind it.

## Users
One family, about five phones, ages from children to older relatives. The shopper (the owner or their father) works the Cart one-handed in a store, often outdoors in bright light and in a hurry. Everyone else adds items from home, relaxed, often in the evening in dim light. Arabic speakers only.

## Product Purpose
Talabatna (طلباتنا) is a family grocery cart. Anyone at home adds what the house needs in two taps, with no typing. The shopper swipes items off while shopping, and the family is notified when the shopping is done. Success means older relatives use it without help and the shopper never needs a second list.

## Positioning
A live shared cart that needs no typing and no accounts, built around a catalog of the family's own vocabulary. WhatsApp lists and Notes make everyone type and retype; this does not.

## Operating Context
Android phones, Arabic right-to-left, mostly one-handed. Spotty signal in stores, so it works fully offline and syncs later. No login: a device enters its name once and joins through a private family link sent on WhatsApp.

## Capabilities and Constraints
- Two pages with bottom tabs: Cart (السلة, the default) and Add (أضف). A gear icon at the top-left opens settings, where every row has an icon.
- Cart cards show an emoji, name, quantity and unit, grouped in colored collapsible category sections. Each side's action (bought, later, remove or nothing) is chosen per phone. Bought items drop to the bottom and can be undone. A "خلصت الشراء" button ends the trip.
- Add page: search, a frequently-bought section, and rows with − quantity + and أضف. Adding shows a green "تم الإضافة" popup (about 2s) with "وريني السلة".
- About 150 seeded Egyptian grocery items, with emoji instead of photos. Family can add items and categories.
- Dark and light themes, notifications (items added, shopping finished), an install prompt, and an "update available" prompt.
- Terms follow `GLOSSARY.md`: Family, Member, Catalog item, Category, Cart, Cart entry, Bought, Later, Trip, Unit.

## Evidence on Hand
No logo, brand assets, photos or user research exist. Emoji are the only imagery. Do not invent testimonials or statistics.

## Product Principles
1. Two taps to add, one swipe to shop: never make anyone type when a tap will do.
2. Readable at arm's length, in sunlight, by an older relative: large type, large targets, strong contrast.
3. Motion confirms, never decorates: fast, light, and never in the way of the next tap.
4. The cart is always correct, online or off; notifications are a bonus.
5. Leaving a screen is a sign, not a word: an X closes, a back arrow goes back. Add a text label only when space allows and the sign alone would confuse.

## Accessibility & Inclusion
Older users and young children. Large tap targets and type, contrast that survives outdoor glare, no gesture-only actions (every swipe action has a button in the card detail), reduced-motion respected, native right-to-left layout.
