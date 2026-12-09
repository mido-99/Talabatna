# Example

Copy the shape, not the content.

# Build Talabatna v1: a shared family cart that works offline

## The problem

The repo had the glossary, the decision notes and the design direction, but no app. A family still had no shared list that works in the shop with no signal.

## What we did

- **Shared Cart:** swipe to mark Bought or Later, sort options, a detail sheet, end the Trip, share the list on WhatsApp.
- **Add page:** search that ignores Arabic spelling variants, a frequent-items section, a way to add new items.
- **Settings:** Members, the Family link, the catalog, leaving the Family.
- **Offline sync:** each phone applies a change straight away and queues it; the server applies each change once, so a lost reply never counts an item twice.
- **PWA and push:** installs on the phone, shows a prompt for a new version, and notifies everyone except the person who acted.

## Examples

How long ago an item was added, in plain Egyptian Arabic:

> من ٥ دقايق

> امبارح

## For you

- Confirm: adding to a Bought or Later entry puts it back to needed.
- Confirm: changing an entry's unit resets its quantity to one step of the new unit.
- Not tested on a real Android phone: push delivery, the install flow, the "update required" sheet.
- Before launch, look at the doubtful entries in `data/catalog.seed.json`: the emoji for pomegranate, fig, guava, sugar and beetroot, and the brand names كوكاكولا, اندومي and بامبرز.
- Ticket 13 (schemas, Vercel variables, the cron job, one `pnpm seed` run) is still open.

Refs #4
