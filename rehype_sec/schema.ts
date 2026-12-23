import { defaultSchema } from "rehype-sanitize"

export const schema: typeof defaultSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "section", "caption", "colgroup", "col", "u"],
  // Only generated IDs are allowed; their matching fragment links are rewritten.
  clobber: [],
  attributes: {
    "*": [["id", /^sec-anchor-\d+$/]],
    a: ["href", "title"],
    details: ["open"],
    span: [["dataSecCheckbox", "checked", "unchecked"], ["role", "img"], ["ariaLabel", "Checked box", "Unchecked box"]],
    col: ["span"],
    colgroup: ["span"],
    td: ["colSpan", "rowSpan", ["headers", /^sec-anchor-\d+$/], ["align", "left", "center", "right", "justify"]],
    th: ["colSpan", "rowSpan", "scope", "abbr", ["headers", /^sec-anchor-\d+$/], ["align", "left", "center", "right", "justify"]],
    h2: [["dataSecItem", /^\d+(?:\.\d+)?$/]],
    h1: [["dataSecItem", /^\d+(?:\.\d+)?$/]],
    h3: [["dataSecItem", /^\d+(?:\.\d+)?$/]],
    h4: [["dataSecItem", /^\d+(?:\.\d+)?$/]],
    h5: [["dataSecItem", /^\d+(?:\.\d+)?$/]],
    h6: [["dataSecItem", /^\d+(?:\.\d+)?$/]],
    img: ["alt"],
    ol: ["start", "reversed"],
    li: ["value"],
  },
  protocols: { href: ["https", "http", "mailto"] },
}
