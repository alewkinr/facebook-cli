---
worth: later
added: 2026-12-17
---
# listing output does not report sold or pending status

Detail pages show "Sold" / "Pending" / "Vendu", but `Listing` has no `status` field. Price tracking
and watches keep treating sold items as live.

Unknown that settles worth: whether the badge has a stable selector. If it does, add
`status: 'available' | 'pending' | 'sold' | null`.
