import type { Element, Root, RootContent } from "hast"
import { textContent, walkElements } from "./markup"

const heading = /^h[1-6]$/
const item = /^item\s+(\d+(?:\.\d+)?)(?=$|[.\s:–—-])/i
const proposal = /^proposal\s+(?:no\.?\s*)?\d+\b/i
const administrative = /^(?:table of contents|documents incorporated by reference|signatures?|filing fee|payment of filing fee)\s*:?$/i

export function detectSections() {
  return (tree: Root) => {
    walkElements(tree, (node) => {
      delete node.properties.dataSecItem
      if (!/^(?:h[1-6]|p|div)$/.test(node.tagName)) return
      const legacyBlock = !heading.test(node.tagName)
      const inlineOnly = legacyBlock && node.children.every((child) =>
        child.type !== "element" || /^(?:a|span|strong|em|u|br|sup|sub)$/.test(child.tagName))
      if (legacyBlock && !inlineOnly) return
      const label = textContent(node).replace(/\s+/g, " ").trim()
      const code = item.exec(label)?.[1]
      const hasLink = node.children.some((child) => child.type === "element" && child.tagName === "a" && child.properties.href)
      const anchoredTitle = (node.properties.id || node.children.some((child) =>
        child.type === "element" && child.tagName === "a" && child.properties.id)) &&
        node.children.some((child) => child.type === "element" && child.tagName === "strong" &&
          textContent(child).replace(/\s+/g, " ").trim() === label)
      if (inlineOnly && !hasLink && label.length <= 180 &&
          label && (code || proposal.test(label) || administrative.test(label) || anchoredTitle)) {
        node.tagName = "h2"
      }
      if (heading.test(node.tagName) && code) node.properties.dataSecItem = code
    })
  }
}

export function collapseAdministrativeSections() {
  return (tree: Root) => groupSections(tree)
}

function groupSections(parent: Root | Element) {
  // Do not restructure table cells, existing disclosures or inline markup.
  for (const child of parent.children) {
    if (child.type === "element" && /^(?:div|main|article|section)$/.test(child.tagName)) groupSections(child)
  }

  const output: RootContent[] = []
  let start = -1
  for (const [index, child] of parent.children.entries()) {
    if (child.type !== "element" || !heading.test(child.tagName)) continue
    if (start < 0) output.push(...parent.children.slice(0, index))
    else output.push(section(parent.children.slice(start, index), true))
    start = index
  }
  if (start < 0) return
  output.push(section(parent.children.slice(start), false))
  if (parent.type === "root") parent.children = output
  else parent.children = output.filter((child) => child.type !== "doctype")
}

function section(nodes: RootContent[], bounded: boolean): Element {
  const [title, ...rest] = nodes.filter((node) => node.type !== "doctype")
  if (bounded && title?.type === "element" && administrative.test(textContent(title).trim()) &&
      rest.some((node) => node.type !== "text" || node.value.trim())) {
    const summary: Element = { type: "element", tagName: "summary", properties: {}, children: [title] }
    return { type: "element", tagName: "details", properties: {}, children: [summary, ...rest] }
  }
  return { type: "element", tagName: "section", properties: {}, children: title ? [title, ...rest] : rest }
}
