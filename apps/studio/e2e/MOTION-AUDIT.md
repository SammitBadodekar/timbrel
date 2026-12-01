# Motion audit

transitions-agent **0.11.1** · **10 → 94/100** · 48 files. Required target: 75+.

The remaining static flags include a modal misidentified as a dropdown, tooltip delay applied by the shared Provider, and a literal duration inside a preserved upstream recipe. The user selected Revamp and completed CLI sign-in. The hosted service rejected the Revamp request because the connected license is on the Free plan; Revamp requires Business. No proposed fix or app change was applied. See `revamp-output.log`.

| Component / location | Motion seen by scanner | Result | Recipe |
|---|---|---|---|
| Drag drop physics · src/assets/main.css:292 | — ms in / — ms out; scale — | Hand-rolled | [drag-drop-physics](https://transitions.dev/transitions/drag-drop-with-physics) |
| Modal · src/assets/main.css:511 | 250 ms in / 150 ms out; scale 0.96 | Hand-rolled | [modal](https://transitions.dev/transitions/modal-open-close) |
| Card resize · src/assets/main.css:569 | 300 ms in / — ms out; scale — | Hand-rolled | [card-resize](https://transitions.dev/transitions/card-resize) |
| Dropdown menu · src/assets/main.css:685 | 250 ms in / 150 ms out; scale 0.97 | Hand-rolled | [menu-dropdown](https://transitions.dev/transitions/menu-dropdown) |
| Tooltip · src/assets/main.css:695 | 150 ms in / 50 ms out; scale 0.98 | Hand-rolled | [tooltip](https://transitions.dev/transitions/tooltip-open-close) |
| Number pop-in · src/assets/main.css:726 | 500 ms in / — ms out; scale — | Matches recipe | [number-pop-in](https://transitions.dev/transitions/number-pop-in) |
| Skeleton loader and reveal · src/assets/main.css:1594 | — ms in / — ms out; scale — | Hand-rolled | [skeleton-reveal](https://transitions.dev/transitions/skeleton-loader-and-reveal) |
| Modal · src/assets/recipes.css:11 | 250 ms in / 150 ms out; scale 0.96 | Matches recipe | [modal](https://transitions.dev/transitions/modal-open-close) |
| Text states swap · src/assets/recipes.css:48 | 150 ms in / — ms out; scale — | Matches recipe | [text-states-swap](https://transitions.dev/transitions/text-states-swap) |
| Success check · src/assets/recipes.css:96 | 500 ms in / — ms out; scale — | Matches recipe | [success-check](https://transitions.dev/transitions/success-check) |
| Page side-by-side · src/assets/recipes.css:191 | 250 ms in / — ms out; scale — | Matches recipe | [page-side-by-side](https://transitions.dev/transitions/page-side-by-side) |
| Toggle · src/assets/recipes.css:236 | 350 ms in / — ms out; scale — | Matches recipe | [toggle](https://transitions.dev/transitions/toggle) |
| Texts reveal · src/assets/recipes.css:299 | 500 ms in / — ms out; scale — | Matches recipe | [texts-reveal](https://transitions.dev/transitions/texts-reveal) |
| Tabs sliding · src/assets/recipes.css:381 | 250 ms in / — ms out; scale — | Matches recipe | [tabs-sliding](https://transitions.dev/transitions/tabs-sliding) |
| Card resize · src/assets/recipes.css:460 | 300 ms in / — ms out; scale — | Matches recipe | [card-resize](https://transitions.dev/transitions/card-resize) |
| Dropdown menu · src/assets/recipes.css:618 | 250 ms in / 150 ms out; scale 0.97 | Matches recipe | [menu-dropdown](https://transitions.dev/transitions/menu-dropdown) |
| Tooltip · src/assets/recipes.css:679 | 150 ms in / 50 ms out; scale 0.98 | Matches recipe | [tooltip](https://transitions.dev/transitions/tooltip-open-close) |
| Modal backdrop · src/components/ui/dialog.tsx:37 | 250 ms in / 150 ms out; scale — | Matches recipe | [modal](https://transitions.dev/transitions/modal-open-close) |
| Dropdown menu · src/components/ui/dialog.tsx:59 | 250 ms in / 150 ms out; scale 0.96 | Built wrong (scanner) | [menu-dropdown](https://transitions.dev/transitions/menu-dropdown) |
| Dropdown menu · src/components/ui/dropdown-menu.tsx:39 | 250 ms in / 150 ms out; scale 0.97 | Hand-rolled | [menu-dropdown](https://transitions.dev/transitions/menu-dropdown) |
| Dropdown menu · src/components/ui/dropdown-menu.tsx:243 | 250 ms in / 150 ms out; scale 0.97 | Hand-rolled | [menu-dropdown](https://transitions.dev/transitions/menu-dropdown) |
| Tooltip · src/components/ui/tooltip.tsx:40 | 150 ms in / 50 ms out; scale 0.98 | Off motion scale | [tooltip](https://transitions.dev/transitions/tooltip-open-close) |

## hardcoded-duration

- src/assets/recipes.css:326 — Literal duration in "transition:
    opacity 200ms ease,
    transform 0s linear,". Use a motion token (var(--duration-fast) etc. from the transitions.dev scale) so the whole app moves consistently.

## off-scale

- src/components/ui/tooltip.tsx:40 — tooltip delay: 0ms -> 80ms (var(--duration-micro)). A short intent delay stops a passing cursor from triggering it

## recipe-available

- src/assets/main.css:292 — Hand-rolled drag drop physics. The transitions.dev Drag drop physics recipe (Pro) fits: A drag that lifts and tilts with velocity, then settles into a drop zone.
- src/assets/main.css:511 — Hand-rolled modal. The transitions.dev Modal open / close recipe: 250ms in, 150ms out, scale from 0.96, smooth ease-out.
- src/assets/main.css:569 — Hand-rolled card resize. The transitions.dev Card resize recipe: 300ms in, smooth ease-out.
- src/assets/main.css:685 — Hand-rolled dropdown menu. The transitions.dev Menu dropdown recipe: 250ms in, 150ms out, scale from 0.97, smooth ease-out, grows from its trigger.
- src/assets/main.css:695 — Hand-rolled tooltip. The transitions.dev Tooltip open/close recipe: 80ms intent delay, 150ms in, 50ms out, scale from 0.98.
- src/assets/main.css:1594 — Hand-rolled skeleton loader and reveal. The transitions.dev Skeleton loader and reveal recipe fits: A placeholder that loads then reveals real content: list rows, cards, profile headers.
- src/components/ui/dropdown-menu.tsx:39 — Hand-rolled dropdown menu. The transitions.dev Menu dropdown recipe: 250ms in, 150ms out, scale from 0.97, smooth ease-out, grows from its trigger.
- src/components/ui/dropdown-menu.tsx:243 — Hand-rolled dropdown menu. The transitions.dev Menu dropdown recipe: 250ms in, 150ms out, scale from 0.97, smooth ease-out, grows from its trigger.

## recipe-mismatch

- src/components/ui/dialog.tsx:59 — Dropdown menu grows from its center, not from its trigger. The transitions.dev Menu dropdown recipe: 250ms in, 150ms out, scale from 0.97, smooth ease-out, grows from its trigger.
