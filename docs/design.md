# Website design

The website follows Apple's Human Interface Guidelines: a light gray page, white cards, one blue accent, and status colors used only to say how the tank is doing. The full research is in the design proposal shared in the project; this page keeps what the code relies on.

## Colors

Text contrast was checked against WCAG AA (4.5:1 for text).

| Role | Color | Contrast |
|---|---|---|
| Page background | `#F5F5F7` | |
| Card | `#FFFFFF` | |
| Main text | `#1D1D1F` | 16.8 on white |
| Secondary text | `#6E6E73` | 5.07 on white, 4.66 on the page |
| Accent (links, active tab, primary button) | `#0066CC` | 5.57 on white |
| Normal: dot / text / pill | `#34C759` / `#007A2D` / `#E9F7EE` | 4.97 |
| Close to a limit: dot / text / pill | `#FF8D28` / `#B24A00` / `#FFF4E5` | 4.99 |
| Outside the safe range: dot / text / pill | `#FF383C` / `#D70015` / `#FFEEEF` | 4.80 |
| Old data: text / pill | `#6E6E73` / `#F2F2F7` | 4.54 |
| pH not calibrated: text / pill | `#564ADE` / `#EFEEFC` | 5.34 |
| Temperature chart line | `#F56300` | |
| pH chart line | `#0066CC` | |

Every status pill has its own icon shape (check, triangle, octagon, clock, slashed circle), so the state never depends on color alone.

## Status rule

A reading card shows:

- **Bình thường** inside the safe range,
- **Cảnh báo** within 10% of the range's width from a limit (`WARN_BAND` in `frontend/src/components/MetricCard.tsx`; display only, no alert is raised),
- **Nguy hiểm** outside the range, with a red outline on the card.

## Type and layout

- System font stack (San Francisco on Apple devices), body 17 px, page titles 34 px bold, big readings 44 to 56 px.
- Cards have 20 px corners and a soft shadow, no borders.
- Buttons and tabs are at least 44 px tall.
- On screens under 700 px the navigation moves to a tab bar at the bottom.
- Animations are turned off when the system asks for reduced motion.
