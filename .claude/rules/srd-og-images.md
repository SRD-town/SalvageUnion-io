---
paths:
  - 'apps/web/src/lib/ogCard.ts'
  - 'apps/web/astro/build/ogCards.ts'
  - 'apps/web/src/components/islands/OgCardIsland.tsx'
  - 'apps/web/src/components/compositions/OgCard*'
  - 'apps/web/src/components/compositions/ogCardText.ts'
  - 'apps/web/src/components/atoms/ChapterBand*'
---

# srd social preview images (og:image)

- An entity page's `og:image` is `OgCard`, built from its own parts
  by `ogCardForEntity`; `apps/web/src/lib/ogCard.ts` (`ogCardFor`, `ogMetaFor`,
  `ogImagePath`) is where the island, the build and pages agree. A page
  names `/{schemaId}/{itemId}.og.png` (a pattern's is
  `…/pattern/{patternId}.og.png`), a file the build writes.
- The build draws every one (Jrvs, 2026-12-16): `astro/build/ogCards.ts`
  hands the kit's `pageShots` the list; Chromium photographs `/og-card/`
  from the build's output, swapping cards in place (`__ogSetEntity`). A card
  that never draws fails the build. The Worker draws only players' previews
  (`src/worker/linkPreview.ts`).
- `og:title` names it and its kind, `og:description` its stats and summary,
  `theme-color` the band's tone. Art sits inside the card (`OG_ART_WIDTH`).
