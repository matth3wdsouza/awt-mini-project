// Business rules for the menu. No req, no res.
// Full CRUD on MenuItem.

// TODO:
//   list()        - all items, optionally filter by category / available
//   getById()
//   create()
//   update()
//   remove()      - 404 if missing

// NOTE: price changes here snapshot into ORDER unitPrice at insert time.
// See DESIGN.md for why populate() alone is the wrong tool for totals.
