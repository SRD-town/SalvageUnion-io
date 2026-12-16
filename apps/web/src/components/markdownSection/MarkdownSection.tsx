import type { CSSProperties } from 'react'
import { createElement } from 'react'
import { fontSize, space } from '../../design/tokens'
import { SlabSection } from '../containers/SlabSection'
import { InlineMarkdown } from './InlineMarkdown'
import { parseMarkdownSection } from './parseMarkdownSection'

type MarkdownSectionProps = {
  /** Raw contents of a repo-root prose document. */
  markdown: string
}

const SECTION = {
  display: 'flex',
  // The kit's prose sheet gives way: the page's measure holds it, and the
  // section's ink and face are its host's, as they were.
  maxInlineSize: 'none',
  color: 'inherit',
  fontFamily: 'inherit',
  fontWeight: 'inherit',
  fontStyle: 'inherit',
  flexDirection: 'column',
  gap: space[12],
  fontSize: fontSize.lede,
  lineHeight: 1.625,
} satisfies CSSProperties

const LIST = {
  display: 'flex',
  listStyleType: 'disc',
  flexDirection: 'column',
  gap: space[4],
  paddingLeft: space[20],
} satisfies CSSProperties

/**
 * MarkdownSection — a `#` heading plus its blocks, rendered from a raw markdown
 * string, the blocks in the kit's `st-prose`. The heading is a solid `Slab`, the canonical section head on the
 * about/back pages. Blocks are paragraphs and `- ` bullet lists;
 * `[label](href)` links are the only inline markdown interpreted.
 *
 * The prose is NOT held here: it lives in a repo-root document
 * (the shared bio from jrvs-works/about, `LLM_STATEMENT.md`, `SPECIAL_THANKS.md`) and is passed in raw, so the two sites
 * cannot drift apart and the wording can be edited without touching component
 * code. The library stays data-source agnostic, and each app reads the file
 * the way its build allows (the reference site via `node:fs`, the app via a Vite `?raw` import).
 */
export function MarkdownSection({ markdown }: MarkdownSectionProps) {
  const { heading, blocks } = parseMarkdownSection(markdown)

  const body = blocks.map((block) =>
    block.kind === 'list' ? (
      <ul key={block.items.join('|')} style={LIST}>
        {block.items.map((item) => (
          <li key={item}>
            <InlineMarkdown text={item} />
          </li>
        ))}
      </ul>
    ) : (
      <p key={block.text}>
        <InlineMarkdown text={block.text} />
      </p>
    )
  )

  // The blocks are kithtown/ui's long-form text, `st-prose`, worn through
  // the kit's prose sheet (`styles/entry.css`'s `su-kit` layer) under this
  // site's own rules. Its script is never loaded: it would adopt that sheet
  // over the site's.
  const prose = createElement('st-prose', { style: SECTION }, body)
  if (!heading) return <section>{prose}</section>
  return (
    <SlabSection as="h2" title={heading} page bodyStyle={SECTION}>
      {prose}
    </SlabSection>
  )
}
