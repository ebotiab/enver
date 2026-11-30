---
name: add-a-screen
description: >-
  Add or change a screen, a tab or a form of Enver's visor so that it looks and behaves like the rest — theme, primitives, typed data hooks, Spanish copy, tests and screenshots. Use it for any task whose result a person sees in the browser.
---

# Add or change a screen

The contract is the bullet "The visor" in `AGENTS.md`. `src/features/agenda/` is the reference:
`AgendaPage.tsx` (tabs, lists, sheets) and `TaskForm.tsx` (a form). If the API must change first,
do that with `change-the-api`.

1. **Place it.** A view of an existing area is a tab of its screen (`useView`); a new area is a
   folder in `src/features/`, a route in `App.tsx` and an entry with its colour in
   `src/app/areas.ts` (and a token in `src/index.css`). Something a person adds often also goes
   in `src/app/QuickAdd.tsx`.
2. **Logic first.** Whatever is computed (grouping, totals, wording) goes in a `.ts` file with a
   Vitest test next to it; components only draw.
3. **Build from `src/ui/`.** `PageHeader`, `Tabs`, `Section`, `Panel` rows, `Sheet` for forms,
   `Field` controls, `Tick`, `Meter`, `LineChart`, `DeleteButton`, and `Loading` / `LoadError` /
   `Empty` for the three states every list has. Only theme tokens for colour.
4. **Words.** Spanish, sentence case, short. A button says what it does and its confirmation
   uses the same verb. An empty screen says what goes there and offers the way to add it.
5. **Test.** A Playwright test in `e2e/<area>.spec.ts` starting from `mockApi` (`e2e/api.ts`,
   imported as `./api.ts`): what is shown, and the exact body each save sends. It runs on a
   desktop and a phone project.
6. **Look at it.** `make demo` and `make dev`, then the screen at 375 px and on a wide screen, in
   light and dark: nothing overflows sideways, nothing is hidden behind the bottom bar, touch
   targets are at least 40 px.
7. **Check and ship.** `make fmt`, `make check`, `make screenshots` if the pictures in `docs/`
   changed, then `ship-a-change`.
