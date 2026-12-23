import { describe, expect, it } from "vitest"
import { renderSecHtml } from "./index"

describe("renderSecHtml", () => {
  it("emphasizes filing checkboxes without changing the surrounding text", () => {
    const html = renderSecHtml("<p>Rule 415: &#9746;. Other: ☐. Confirmed: ☑.</p>")
    expect(html).toContain('data-sec-checkbox="checked" role="img" aria-label="Checked box">☒</span>.')
    expect(html).toContain('data-sec-checkbox="unchecked" role="img" aria-label="Unchecked box">☐</span>.')
    expect(html).toContain('aria-label="Checked box">☑</span>.')
  })
  it("preserves visible 8-K disclosures and respects SEC item headings", () => {
    const html = renderSecHtml(`<html><head><title>Filing metadata</title></head><body>
      <ix:header><ix:hidden>Hidden facts</ix:hidden></ix:header>
      <div><b>Item 2.02. Results of Operations</b></div>
      <p>The company reported <ix:nonfraction>42</ix:nonfraction> units &amp; equivalents.</p>
      <a href="exhibit99.htm">Exhibit 99</a>
    </body></html>`)
    expect(html).toContain('data-sec-item="2.02"')
    expect(html).toMatch(/The company reported 42 units &(?:amp|#x26); equivalents\./)
    expect(html).toContain('href="exhibit99.htm"')
    expect(html).not.toMatch(/Hidden facts|Filing metadata/)
  })

  it("collapses a bounded proxy administrative section without dropping its contents", () => {
    const html = renderSecHtml(`<p><b>TABLE OF CONTENTS</b></p>
      <p><a href="#vote">Proposal No. 1</a></p>
      <p><a name="vote"></a><b>Proposal No. 1: Election of Directors</b></p>
      <p>Each share is entitled to one vote.</p>`)
    expect(html).toMatch(/<details><summary>.*TABLE OF CONTENTS.*<\/summary>[\s\S]*<\/details>/)
    expect(html).toContain('href="#sec-anchor-1"')
    expect(html).toContain('id="sec-anchor-1"')
    expect(html.indexOf("Each share is entitled to one vote.")).toBeGreaterThan(html.indexOf("</details>"))
  })

  it("retains 10-K table geometry, financial figures, and footnote links", () => {
    const html = renderSecHtml(`<h2>Consolidated Statements</h2>
      <table><caption>In millions</caption><colgroup span="3"></colgroup>
      <thead><tr><th rowspan="2">Metric</th><th colspan="2" scope="colgroup">Fiscal year</th></tr>
      <tr><th id="year" scope="col">2025</th><th scope="col">2024</th></tr></thead>
      <tbody><tr><th scope="row">Net loss<sup><a href="#note">1</a></sup></th>
      <td headers="year" style="text-align:right">(1,234)</td><td>567</td></tr></tbody></table>
      <p id="note">1. Includes restructuring charges.</p>`)
    for (const value of ['rowspan="2"', 'colspan="2"', 'scope="colgroup"', 'align="right"', 'headers="sec-anchor-1"', 'href="#sec-anchor-2"', "(1,234)", "Includes restructuring charges.", "<caption>In millions</caption>"]) {
      expect(html).toContain(value)
    }
  })

  it("returns cleaned content when no sections are found", () => {
    const html = renderSecHtml("<p>First disclosure.</p><p>Second disclosure.</p>")
    expect(html).toBe("<p>First disclosure.</p><p>Second disclosure.</p>")
  })

  it("preserves fixed-width text in legacy plain-text filings", () => {
    expect(renderSecHtml("FORM 10-K\nRevenue     100\nCost         80")).toContain(
      "<pre>FORM 10-K\nRevenue     100\nCost         80</pre>",
    )
  })

  it("keeps only the reader's permitted markup and attributes", () => {
    const html = renderSecHtml('<p id="main" style="color:red">Original wording.</p><a href="ftp://example.com">Reference</a><iframe title="External frame"></iframe>')
    expect(html).toContain('<p id="sec-anchor-1">Original wording.</p>')
    expect(html).toContain("<a>Reference</a>")
    expect(html).not.toMatch(/style=|iframe/)
  })
})
