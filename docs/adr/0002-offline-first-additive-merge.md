# Offline-first, with additive quantity merge and last-write-wins elsewhere

Shoppers have bad signal inside stores, so every change applies on the phone first and syncs later by polling. Two phones can edit the same Cart entry while apart. Quantity changes are stored as deltas and add up (one adds 1, another adds 2, the result is 3), so no add is lost. Every other field (Bought, Later, note, Unit) takes the latest write. We chose this over read-only offline, which is simpler but unusable in the store, and over full conflict prompts, which are too heavy for this audience.
