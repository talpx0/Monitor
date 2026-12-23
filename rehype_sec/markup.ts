import type { Element, Root, RootContent } from "hast"

export function walkElements(parent: Root | Element, visit: (node: Element) => void) {
  for (const child of parent.children) {
    if (child.type === "element") {
      visit(child)
      walkElements(child, visit)
    }
  }
}

export function removeArtifacts() {
  return (tree: Root) => {
    const html = tree.children.find((node): node is Element => node.type === "element" && node.tagName === "html")
    const body = html?.children.find((node) => node.type === "element" && node.tagName === "body")
    if (body?.type === "element") tree.children = body.children

    function clean(parent: Root | Element) {
      const children = parent.children.filter((node) => {
        if (node.type === "comment" || node.type === "doctype") return false
        if (node.type !== "element") return true
        return !/^(?:ix:header|ix:hidden|ix:references|ix:resources|xbrli:context|xbrli:unit|script|style|template|iframe|object|embed)$/.test(node.tagName)
      })
      for (const child of children) if (child.type === "element") clean(child)
      // Root children are also valid here after removing document-level nodes.
      if (parent.type === "root") parent.children = children
      else parent.children = children.filter((child) => child.type !== "doctype")
    }
    clean(tree)
  }
}

const legacyTags: Record<string, string> = {
  b: "strong", i: "em", font: "span", center: "div", tt: "code",
}

export function normalizeMarkup() {
  return (tree: Root) => {
    // Legacy plain-text filings can contain tables aligned with spaces.
    if (tree.children.length && tree.children.every((node) => node.type === "text")) {
      const original = tree.children
      tree.children = [{ type: "element", tagName: "pre", properties: {}, children: original }]
    }
    const anchors = new Map<string, string>()
    let nextAnchor = 0
    walkElements(tree, (node) => {
      if (Object.hasOwn(legacyTags, node.tagName)) node.tagName = legacyTags[node.tagName]!
      if (/^(?:td|th)$/.test(node.tagName) && typeof node.properties.style === "string") {
        const alignment = /(?:^|;)\s*text-align\s*:\s*(left|center|right|justify)(?:\s*!important)?\s*(?:;|$)/i.exec(node.properties.style)
        if (alignment) node.properties.align = alignment[1]!.toLowerCase()
      }
      if (node.tagName === "div" && node.children.some((child) => child.type === "text" && child.value.trim()) &&
          node.children.every((child) => child.type === "text" ||
            (child.type === "element" && /^(?:a|span|strong|em|u|br|sup|sub|code)$/.test(child.tagName)))) {
        node.tagName = "p"
      }
      const id = node.properties.id
      const name = node.tagName === "a" ? node.properties.name : undefined
      if (typeof id === "string" || typeof name === "string") {
        const scoped = "sec-anchor-" + ++nextAnchor
        // Capture both aliases when legacy anchors supply both id and name.
        for (const alias of [id, name]) {
          if (typeof alias === "string" && !anchors.has(alias)) anchors.set(alias, scoped)
        }
        node.properties.id = scoped
      }
      delete node.properties.name
    })
    walkElements(tree, (node) => {
      if (/^(?:td|th)$/.test(node.tagName) && Array.isArray(node.properties.headers)) {
        node.properties.headers = node.properties.headers.flatMap((id) => {
          const target = anchors.get(String(id))
          return target ? [target] : []
        })
      }
      const href = node.properties.href
      if (node.tagName !== "a" || typeof href !== "string" || !href.startsWith("#")) return
      let fragment = href.slice(1)
      try { fragment = decodeURIComponent(fragment) } catch { /* use the literal fragment */ }
      const target = anchors.get(fragment)
      if (target) node.properties.href = "#" + target
      else delete node.properties.href
    })
  }
}

export function textContent(node: RootContent): string {
  if (node.type === "text") return node.value
  if (node.type === "element" && node.tagName === "br") return " "
  if (node.type === "element") return node.children.map(textContent).join("")
  return ""
}
