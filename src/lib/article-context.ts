import { BriefingItem } from "./edition";

export type ArticleExtractionStatus = "full" | "snippet" | "blocked" | "failed";

export interface ArticleContext {
  itemId: string;
  url: string;
  canonicalUrl: string;
  title: string;
  description: string;
  text: string;
  image: string | null;
  publishedAt: string | null;
  extractionStatus: ArticleExtractionStatus;
}

const contextCache = new Map<string, ArticleContext | null>();

function compactWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function extractMetaContent(html: string, property: string): string {
  const escapedProperty = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escapedProperty}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    "i"
  );
  const fallbackPattern = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escapedProperty}["'][^>]*>`,
    "i"
  );
  const match = html.match(pattern) ?? html.match(fallbackPattern);

  return match ? decodeHtmlEntities(match[1]) : "";
}

function extractLinkHref(html: string, rel: string): string {
  const escapedRel = rel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `<link[^>]+rel=["'][^"']*${escapedRel}[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>`,
    "i"
  );
  const fallbackPattern = new RegExp(
    `<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*${escapedRel}[^"']*["'][^>]*>`,
    "i"
  );
  const match = html.match(pattern) ?? html.match(fallbackPattern);

  return match ? decodeHtmlEntities(match[1]) : "";
}

function extractTitle(html: string): string {
  const metaTitle =
    extractMetaContent(html, "og:title") ||
    extractMetaContent(html, "twitter:title") ||
    extractMetaContent(html, "title");
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  return compactWhitespace(metaTitle || decodeHtmlEntities(titleMatch?.[1] ?? ""));
}

function absoluteUrl(value: string | null, baseUrl: string): string | null {
  if (!value) {
    return null;
  }

  try {
    return new URL(value, baseUrl).toString();
  } catch {
    return value;
  }
}

function maybeDate(value: string): string | null {
  if (!value) {
    return null;
  }

  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate.toISOString();
}

function extractJsonLdDates(html: string): string[] {
  const matches = Array.from(
    html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)
  );
  const dates: string[] = [];

  for (const match of matches) {
    try {
      const parsed = JSON.parse(decodeHtmlEntities(match[1]));
      const nodes = Array.isArray(parsed) ? parsed : [parsed, ...(Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [])];

      for (const node of nodes) {
        if (!node || typeof node !== "object") {
          continue;
        }

        const record = node as Record<string, unknown>;
        for (const key of ["datePublished", "dateCreated", "dateModified", "uploadDate"]) {
          if (typeof record[key] === "string") {
            dates.push(record[key]);
          }
        }
      }
    } catch {
      continue;
    }
  }

  return dates;
}

function extractPublishedAt(html: string): string | null {
  const candidates = [
    extractMetaContent(html, "article:published_time"),
    extractMetaContent(html, "article:modified_time"),
    extractMetaContent(html, "og:published_time"),
    extractMetaContent(html, "date"),
    extractMetaContent(html, "pubdate"),
    extractMetaContent(html, "publish_date"),
    extractMetaContent(html, "datePublished"),
    extractMetaContent(html, "dc.date"),
    ...extractJsonLdDates(html),
  ];

  for (const candidate of candidates) {
    const date = maybeDate(candidate);
    if (date) {
      return date;
    }
  }

  return null;
}

function stripHtmlToText(html: string): string {
  const body = html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html;

  return compactWhitespace(
    decodeHtmlEntities(
      body
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
        .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
        .replace(/<[^>]+>/g, " ")
    )
  );
}

function extractArticleText(html: string, maxLength: number): string {
  const description =
    extractMetaContent(html, "og:description") ||
    extractMetaContent(html, "twitter:description") ||
    extractMetaContent(html, "description");
  const pageText = stripHtmlToText(html);
  const combined = compactWhitespace(`${description} ${pageText}`);

  return combined.length > maxLength ? `${combined.slice(0, maxLength - 3).trim()}...` : combined;
}

function extractArticleImage(html: string, baseUrl: string): string | null {
  return absoluteUrl(extractMetaContent(html, "og:image") || extractMetaContent(html, "twitter:image") || null, baseUrl);
}

function extractionStatus(html: string, text: string): ArticleExtractionStatus {
  const accessText = `${html.slice(0, 12000)} ${text.slice(0, 2000)}`.toLowerCase();

  if (
    /enable javascript and cookies to continue|just a moment|security checkpoint|vercel security checkpoint|cloudflare|turnstile|captcha|checking your browser|subscribe to continue|sign in to continue|log in to continue|create an account to continue|continue reading with|already a subscriber|paywall|metered access/.test(
      accessText
    )
  ) {
    return "blocked";
  }

  if (/page not found|404|not found/.test(accessText) && /noindex/.test(accessText)) {
    return "failed";
  }

  if (text.length < 260) {
    return "snippet";
  }

  return "full";
}

function minimalContext(
  item: BriefingItem,
  extractionStatus: ArticleExtractionStatus,
  url = item.link
): ArticleContext {
  return {
    itemId: item.id,
    url: item.link,
    canonicalUrl: url,
    title: "",
    description: "",
    text: "",
    image: null,
    publishedAt: null,
    extractionStatus,
  };
}

async function fetchArticleContext(item: BriefingItem): Promise<ArticleContext | null> {
  const cached = contextCache.get(item.link);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const response = await fetch(item.link, {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": "omglolfyi/0.1 (+https://omglol.fyi)",
      },
      signal: AbortSignal.timeout(4500),
    });

    const contentType = response.headers.get("content-type") ?? "";

    if (!response.ok) {
      const context = minimalContext(
        item,
        response.status === 401 || response.status === 403 || response.status === 429 ? "blocked" : "failed"
      );
      contextCache.set(item.link, context);
      return context;
    }

    if (!contentType.includes("text/html")) {
      const context = minimalContext(item, "failed");
      contextCache.set(item.link, context);
      return context;
    }

    const html = await response.text();
    const text = extractArticleText(html, 1200);

    if (text.length < 160) {
      contextCache.set(item.link, null);
      return null;
    }

    const canonicalUrl = absoluteUrl(extractMetaContent(html, "og:url") || extractLinkHref(html, "canonical"), item.link) ?? item.link;
    const description =
      extractMetaContent(html, "og:description") ||
      extractMetaContent(html, "twitter:description") ||
      extractMetaContent(html, "description");
    const context = {
      itemId: item.id,
      url: item.link,
      canonicalUrl,
      title: extractTitle(html),
      description: compactWhitespace(description),
      text,
      image: extractArticleImage(html, item.link),
      publishedAt: extractPublishedAt(html),
      extractionStatus: extractionStatus(html, text),
    };

    contextCache.set(item.link, context);
    return context;
  } catch (error) {
    console.warn(`Could not fetch article context for ${item.source}:`, error);
    const context = minimalContext(item, "failed");
    contextCache.set(item.link, context);
    return context;
  }
}

export async function fetchArticleContexts(items: BriefingItem[]): Promise<Map<string, ArticleContext>> {
  const contexts = await Promise.all(items.map(fetchArticleContext));

  return new Map(
    contexts
      .filter((context): context is ArticleContext => context !== null)
      .map((context) => [context.itemId, context])
  );
}
