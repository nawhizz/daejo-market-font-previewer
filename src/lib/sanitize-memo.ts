import DOMPurify from "dompurify";

export function sanitizeMemoContent(content: string): string {
    const cleaned = DOMPurify.sanitize(content, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
    // Decode sanitized entities back to text; React escapes them when rendering.
    const container = document.createElement("div");
    container.innerHTML = cleaned;
    return container.textContent || "";
}
