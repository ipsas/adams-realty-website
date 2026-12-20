import { previewPassword } from "@/lib/preview-gate";
import { llmsTxt } from "@/lib/seo/llms";
import { textResponse } from "@/lib/seo/sitemap-xml";

// /llms.txt, for AI assistants (src/lib/seo/llms.ts). Rendered per request, like the sitemaps: a
// build never touches the database, and the edge keeps a complete file for 15 minutes.
export const dynamic = "force-dynamic";

export async function GET() {
  const { text, complete } = await llmsTxt();
  return textResponse(text, { cacheable: complete && !previewPassword() });
}
