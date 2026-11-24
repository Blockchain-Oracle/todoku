# Diagrams

Mermaid sources for the docs' architecture pictures, drawn in Todoku's Payday Paper colours (`mermaid-light.json`, `mermaid-dark.json`; Funnel Sans through `fonts.css`). Node classes (`you`, `app`, `chain`, `escrow`, `outside`, `off`, `ai`) are styled by the themes' CSS.

Render every diagram to light and dark PNGs at 2x into `public/docs/diagrams/`:

```sh
.github/diagrams/render.sh            # all
.github/diagrams/render.sh system     # one
```

Needs `mmdc` (`@mermaid-js/mermaid-cli`) and Google Chrome. After a re-render, update the sizes in `src/components/docs/diagram.tsx` and look at every PNG.
