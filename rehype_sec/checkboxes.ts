import type { Element, Root } from "hast"

export function highlightCheckboxes() {
  return (tree: Root) => {
    function decorate(parent: Root | Element) {
      for (let index = parent.children.length - 1; index >= 0; index--) {
        const node = parent.children[index]
        if (node?.type === "element") decorate(node)
        if (node?.type !== "text" || !/[☐☑☒]/u.test(node.value)) continue

        const parts = node.value.split(/([☐☑☒][\uFE0E\uFE0F]?)/u)
        parent.children.splice(index, 1, ...parts.flatMap<Element | typeof node>((value, part) => {
          if (!value) return []
          if (part % 2 === 0) return [{ type: "text", value }]
          return [{
            type: "element",
            tagName: "span",
            properties: {
              dataSecCheckbox: value.startsWith("☐") ? "unchecked" : "checked",
              role: "img",
              ariaLabel: value.startsWith("☐") ? "Unchecked box" : "Checked box",
            },
            children: [{ type: "text", value }],
          }]
        }))
      }
    }
    decorate(tree)
  }
}
