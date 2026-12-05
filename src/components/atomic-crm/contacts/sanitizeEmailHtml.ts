import DOMPurify from "dompurify";

export function sanitizeEmailHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ["table", "thead", "tbody", "tfoot", "tr", "th", "td"],
    ADD_ATTR: [
      "style",
      "colspan",
      "rowspan",
      "cellpadding",
      "cellspacing",
      "border",
    ],
  });
}
