export type AccessStatus = "open" | "metered" | "paywalled" | "login" | "unknown";

export interface SourceAccess {
  status: AccessStatus;
  label: string;
  rank: number;
}

const sourceAccessPolicy: Record<string, SourceAccess> = {
  "anthropic": { status: "open", label: "open", rank: 0 },
  "ars technica": { status: "open", label: "open", rank: 0 },
  "google": { status: "open", label: "open", rank: 0 },
  "google deepmind": { status: "open", label: "open", rank: 0 },
  "hugging face": { status: "open", label: "open", rank: 0 },
  "meta ai": { status: "open", label: "open", rank: 0 },
  "microsoft": { status: "open", label: "open", rank: 0 },
  "nvidia blog": { status: "open", label: "open", rank: 0 },
  "nvidia developer": { status: "open", label: "open", rank: 0 },
  "openai": { status: "open", label: "open", rank: 0 },
  "planet ai": { status: "open", label: "open", rank: 0 },
  "techcrunch": { status: "open", label: "open", rank: 0 },
  "the verge": { status: "open", label: "open", rank: 0 },
  "venturebeat": { status: "open", label: "open", rank: 0 },
  "wired": { status: "metered", label: "metered", rank: 1 },
  "mit technology review": { status: "metered", label: "metered", rank: 1 },
  "new york times": { status: "metered", label: "metered", rank: 1 },
  "the atlantic": { status: "metered", label: "metered", rank: 1 },
  "bloomberg": { status: "paywalled", label: "paywall", rank: 2 },
  "business insider": { status: "paywalled", label: "paywall", rank: 2 },
  "financial times": { status: "paywalled", label: "paywall", rank: 2 },
  "the information": { status: "paywalled", label: "paywall", rank: 2 },
  "wall street journal": { status: "paywalled", label: "paywall", rank: 2 },
  "medium": { status: "login", label: "login", rank: 3 },
  "substack": { status: "login", label: "login", rank: 3 },
  "x": { status: "login", label: "login", rank: 3 },
};

const hostAccessPolicy: Record<string, SourceAccess> = {
  "anthropic.com": sourceAccessPolicy.anthropic,
  "arstechnica.com": sourceAccessPolicy["ars technica"],
  "bloomberg.com": sourceAccessPolicy.bloomberg,
  "businessinsider.com": sourceAccessPolicy["business insider"],
  "deepmind.google": sourceAccessPolicy["google deepmind"],
  "ft.com": sourceAccessPolicy["financial times"],
  "huggingface.co": sourceAccessPolicy["hugging face"],
  "medium.com": sourceAccessPolicy.medium,
  "mit.edu": sourceAccessPolicy.openai,
  "newyorker.com": { status: "metered", label: "metered", rank: 1 },
  "nytimes.com": sourceAccessPolicy["new york times"],
  "openai.com": sourceAccessPolicy.openai,
  "substack.com": sourceAccessPolicy.substack,
  "techcrunch.com": sourceAccessPolicy.techcrunch,
  "theatlantic.com": sourceAccessPolicy["the atlantic"],
  "theinformation.com": sourceAccessPolicy["the information"],
  "theverge.com": sourceAccessPolicy["the verge"],
  "venturebeat.com": sourceAccessPolicy.venturebeat,
  "wired.com": sourceAccessPolicy.wired,
  "wsj.com": sourceAccessPolicy["wall street journal"],
  "x.com": sourceAccessPolicy.x,
};

const unknownAccess: SourceAccess = { status: "unknown", label: "unknown", rank: 4 };

function normalizeSource(source: string): string {
  return source.toLowerCase().replace(/\s+/g, " ").trim();
}

function hostnameFromLink(link: string): string | null {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function sourceAccess(source: string, link = ""): SourceAccess {
  const normalizedSource = normalizeSource(source);
  const bySource = sourceAccessPolicy[normalizedSource];

  if (bySource) {
    return bySource;
  }

  const hostname = hostnameFromLink(link);
  if (!hostname) {
    return unknownAccess;
  }

  const exactHost = hostAccessPolicy[hostname];
  if (exactHost) {
    return exactHost;
  }

  const matchingHost = Object.entries(hostAccessPolicy).find(([host]) => hostname === host || hostname.endsWith(`.${host}`));
  return matchingHost?.[1] ?? unknownAccess;
}

export function compareSourceAccess(
  a: { source: string; link: string },
  b: { source: string; link: string }
): number {
  return sourceAccess(a.source, a.link).rank - sourceAccess(b.source, b.link).rank;
}
