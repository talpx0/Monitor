import { unified } from "unified"
import rehypeParse from "rehype-parse"
import rehypeSanitize from "rehype-sanitize"
import rehypeStringify from "rehype-stringify"

import { removeArtifacts, normalizeMarkup } from "./markup"
import { detectSections, collapseAdministrativeSections } from "./sections"
import { schema } from "./schema"
import { highlightCheckboxes } from "./checkboxes"

const processor = unified()
  .use(rehypeParse)
  .use(removeArtifacts)
  .use(normalizeMarkup)
  .use(detectSections)
  .use(collapseAdministrativeSections)
  .use(highlightCheckboxes)
  .use(rehypeSanitize, schema)
  .use(rehypeStringify)
  .freeze()

export function renderSecHtml(rawHtml: string): string {
  return String(processor.processSync(rawHtml))
}
