import { describe, expect, it } from "vitest";
import { buildCsv, escapeCsvCell, escapeHtml } from "@/lib/securityOutput";

describe("safe output helpers", () => {
  it("neutralizes spreadsheet formulas while preserving ordinary negative numbers", () => {
    expect(escapeCsvCell("=HYPERLINK(\"https://example.com\")")).toBe('"\'=HYPERLINK(""https://example.com"")"');
    expect(escapeCsvCell("  +SUM(A1:A2)")).toBe('"\'  +SUM(A1:A2)"');
    expect(escapeCsvCell(-12.5)).toBe('"-12.5"');
  });

  it("quotes delimiters and embedded quotes in CSV fields", () => {
    expect(buildCsv([["a,b", 'say "hello"']])).toBe('"a,b","say ""hello"""');
  });

  it("escapes user text before inserting it into HTML", () => {
    expect(escapeHtml(`<script title="x">it's</script>`)).toBe(
      "&lt;script title=&quot;x&quot;&gt;it&#39;s&lt;/script&gt;",
    );
  });
});