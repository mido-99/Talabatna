-- Quantities become whole numbers: a step is now one whole unit.
-- A quarter-kilo step count rounds up to whole kilos, a half-litre count to whole litres.
UPDATE "talabatna"."cart_entry" SET "qty_steps" = CEIL("qty_steps" / 4.0)::integer WHERE "unit" = 'kilo';--> statement-breakpoint
UPDATE "talabatna"."cart_entry" SET "qty_steps" = CEIL("qty_steps" / 2.0)::integer WHERE "unit" = 'liter';--> statement-breakpoint
-- Cheese is counted in plates. Only seeded defaults still on box are changed, so a unit someone chose is kept.
UPDATE "talabatna"."catalog_item" SET "default_unit" = 'plate' WHERE "slug" IN ('white-cheese', 'romy-cheese', 'cheddar-cheese', 'processed-cheese') AND "default_unit" = 'box';
