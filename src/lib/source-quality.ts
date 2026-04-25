export type SourceKind = "official" | "research" | "newsroom" | "trade" | "aggregator" | "community" | "unknown";

export interface SourceQuality {
  kind: SourceKind;
  authority: number;
  aiFocus: number;
  originality: number;
  noisePenalty: number;
}

const unknownSourceQuality: SourceQuality = {
  kind: "unknown",
  authority: 1,
  aiFocus: 0,
  originality: 1,
  noisePenalty: 1,
};

const sourceQualityPolicy: Record<string, SourceQuality> = {
  "anthropic": { kind: "official", authority: 5, aiFocus: 5, originality: 4, noisePenalty: 0 },
  "google deepmind": { kind: "official", authority: 5, aiFocus: 5, originality: 4, noisePenalty: 0 },
  "hugging face": { kind: "research", authority: 4, aiFocus: 5, originality: 3, noisePenalty: 1 },
  "meta ai": { kind: "official", authority: 5, aiFocus: 5, originality: 4, noisePenalty: 0 },
  "microsoft": { kind: "official", authority: 5, aiFocus: 4, originality: 4, noisePenalty: 0 },
  "nvidia blog": { kind: "official", authority: 4, aiFocus: 4, originality: 4, noisePenalty: 1 },
  "nvidia developer": { kind: "official", authority: 4, aiFocus: 5, originality: 4, noisePenalty: 1 },
  "openai": { kind: "official", authority: 5, aiFocus: 5, originality: 4, noisePenalty: 0 },
  "ars technica": { kind: "newsroom", authority: 4, aiFocus: 2, originality: 4, noisePenalty: 0 },
  "techcrunch": { kind: "newsroom", authority: 4, aiFocus: 3, originality: 4, noisePenalty: 1 },
  "the verge": { kind: "newsroom", authority: 4, aiFocus: 3, originality: 4, noisePenalty: 1 },
  "venturebeat": { kind: "trade", authority: 4, aiFocus: 5, originality: 3, noisePenalty: 1 },
  "wired": { kind: "newsroom", authority: 4, aiFocus: 2, originality: 4, noisePenalty: 0 },
  "mit technology review": { kind: "newsroom", authority: 5, aiFocus: 4, originality: 4, noisePenalty: 0 },
  "planet ai": { kind: "aggregator", authority: 2, aiFocus: 5, originality: 1, noisePenalty: 3 },
  "marktechpost": { kind: "aggregator", authority: 2, aiFocus: 5, originality: 1, noisePenalty: 3 },
};

const hostQualityPolicy: Record<string, SourceQuality> = {
  "anthropic.com": sourceQualityPolicy.anthropic,
  "arstechnica.com": sourceQualityPolicy["ars technica"],
  "deepmind.google": sourceQualityPolicy["google deepmind"],
  "developer.nvidia.com": sourceQualityPolicy["nvidia developer"],
  "huggingface.co": sourceQualityPolicy["hugging face"],
  "marktechpost.com": sourceQualityPolicy.marktechpost,
  "metaresearch.com": sourceQualityPolicy["meta ai"],
  "microsoft.com": sourceQualityPolicy.microsoft,
  "mit.edu": sourceQualityPolicy["mit technology review"],
  "nvidia.com": sourceQualityPolicy["nvidia blog"],
  "openai.com": sourceQualityPolicy.openai,
  "techcrunch.com": sourceQualityPolicy.techcrunch,
  "technologyreview.com": sourceQualityPolicy["mit technology review"],
  "theverge.com": sourceQualityPolicy["the verge"],
  "venturebeat.com": sourceQualityPolicy.venturebeat,
  "wired.com": sourceQualityPolicy.wired,
};

function normalizeSource(source: string): string {
  return source.toLowerCase().replace(/\s+/g, " ").trim();
}

const sourceFamilyPolicy: Record<string, string> = {
  anthropic: "anthropic",
  "google deepmind": "google",
  "hugging face": "hugging-face",
  "meta ai": "meta",
  microsoft: "microsoft",
  "nvidia blog": "nvidia",
  "nvidia developer": "nvidia",
  openai: "openai",
  "ars technica": "ars-technica",
  techcrunch: "techcrunch",
  "the verge": "the-verge",
  venturebeat: "venturebeat",
  wired: "wired",
  "mit technology review": "mit-technology-review",
  "planet ai": "planet-ai",
  marktechpost: "marktechpost",
};

function hostnameFromLink(link: string): string | null {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function sourceFamily(source: string, link = ""): string {
  const normalized = normalizeSource(source);
  const bySource = sourceFamilyPolicy[normalized];
  if (bySource) {
    return bySource;
  }

  const hostname = hostnameFromLink(link);
  if (!hostname) {
    return normalized || "unknown";
  }

  if (hostname === "developer.nvidia.com" || hostname === "blogs.nvidia.com" || hostname.endsWith(".nvidia.com")) {
    return "nvidia";
  }

  if (hostname === "openai.com" || hostname.endsWith(".openai.com")) {
    return "openai";
  }

  if (hostname === "huggingface.co" || hostname.endsWith(".huggingface.co")) {
    return "hugging-face";
  }

  if (hostname === "deepmind.google" || hostname.endsWith(".google")) {
    return "google";
  }

  return hostname.replace(/^www\./, "");
}

export function sourceQuality(source: string, link = ""): SourceQuality {
  const bySource = sourceQualityPolicy[normalizeSource(source)];
  if (bySource) {
    return bySource;
  }

  const hostname = hostnameFromLink(link);
  if (!hostname) {
    return unknownSourceQuality;
  }

  const exactHost = hostQualityPolicy[hostname];
  if (exactHost) {
    return exactHost;
  }

  const matchingHost = Object.entries(hostQualityPolicy).find(
    ([host]) => hostname === host || hostname.endsWith(`.${host}`)
  );

  return matchingHost?.[1] ?? unknownSourceQuality;
}

export function sourceQualityScore(source: string, link = ""): number {
  const quality = sourceQuality(source, link);
  return quality.authority + quality.aiFocus + quality.originality - quality.noisePenalty;
}

export function sourceAiBias(source: string, link = ""): number {
  const quality = sourceQuality(source, link);

  if (quality.kind === "aggregator") {
    return 0;
  }

  return Math.min(2, Math.max(0, quality.aiFocus - 3));
}

export function isOfficialSource(source: string, link = ""): boolean {
  return sourceQuality(source, link).kind === "official";
}

export function isTrustedSource(source: string, link = ""): boolean {
  const quality = sourceQuality(source, link);
  return quality.kind === "official" || quality.kind === "research" || quality.kind === "newsroom" || quality.kind === "trade";
}

export function isWeakSource(source: string, link = ""): boolean {
  const quality = sourceQuality(source, link);
  return quality.kind === "aggregator" || quality.kind === "unknown" || quality.kind === "community";
}
