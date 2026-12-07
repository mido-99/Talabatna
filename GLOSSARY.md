# Talabatna

An Arabic family grocery cart. Family members add what the house needs, and whoever goes shopping works through it.

## Language

### People

**Family**:
The private group that shares one Cart and one Catalog. There is exactly one.
_Avoid_: Household, group, account, team

**Member**:
A phone that has joined the Family under a chosen name.
_Avoid_: User, account, profile

**Family link**:
The secret link that lets a phone join the Family. It can be regenerated, which cancels the old one.
_Avoid_: Invite, join code, token

### What can be bought

**Catalog**:
The Family's list of everything that can be added to the Cart.
_Avoid_: Inventory, product list, menu

**Catalog item**:
One thing in the Catalog, with a name, an emoji, a Category and a default Unit. Seeded items can be hidden but not deleted.
_Avoid_: Product, SKU

**Category**:
A colored group of Catalog items, such as خضار. Seeded, and the Family can add more.
_Avoid_: Section, aisle, tag

**Unit**:
How a quantity is counted, such as كيلو or علبة. Each Unit has its own step size.
_Avoid_: Measure, type

### Shopping

**Cart**:
The Family's current list of things that are wanted. The Cart page shows it.
_Avoid_: List, basket, shopping list

**Cart entry**:
A Catalog item in the Cart with a quantity, a Unit, a note and the Members who added it. There is at most one per Catalog item.
_Avoid_: Cart item, line, row

**Bought**:
The state of a Cart entry that has been picked up. It stays at the bottom of the Cart until the Trip ends.
_Avoid_: Done, checked, purchased

**Later**:
The state of a Cart entry that is not needed on this Trip. It waits in a collapsed section and survives the end of a Trip.
_Avoid_: Saved, snoozed, postponed

**Trip**:
One shopping outing. It ends when a Member taps خلصت الشراء, which removes all Bought entries.
_Avoid_: Session, order, run
