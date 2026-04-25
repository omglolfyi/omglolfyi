import { createHash } from "crypto";
import { RSSArticle } from "./rss";
import { compareSourceAccess, sourceAccess, type AccessStatus } from "./source-access";
import {
  isOfficialSource,
  isTrustedSource,
  isWeakSource,
  sourceFamily,
  sourceAiBias,
  sourceQuality,
  sourceQualityScore,
} from "./source-quality";

export type EditionType = "am" | "pm";
export type BriefingCategory = "omg" | "lol" | "fyi";

export interface BriefingSourceLink {
  title: string;
  source: string;
  link: string;
  accessStatus?: AccessStatus;
}

export interface BriefingItem {
  id: string;
  title: string;
  summary: string;
  brief: string[];
  whyItMatters: string;
  source: string;
  link: string;
  canonicalUrl?: string;
  accessStatus?: AccessStatus;
  extractionStatus?: "full" | "snippet" | "blocked" | "failed";
  image: string | null;
  category: BriefingCategory;
  hypeScore: 1 | 2 | 3 | 4 | 5;
  publishedAt: string;
  relatedLinks: BriefingSourceLink[];
  agentGenerated?: boolean;
}

export interface DailyEdition {
  id: string;
  type: EditionType;
  label: string;
  generatedAt: string;
  nextDropAt: string;
  take: {
    headline: string;
    body: string;
    filedAt: string;
    signalCount: number;
    sourceCount: number;
    sources: string[];
  };
  lead: BriefingItem | null;
  topStories: BriefingItem[];
  omg: BriefingItem | null;
  lol: BriefingItem | null;
  fyi: BriefingItem | null;
  sources: string[];
}

type ScoredArticle = BriefingItem & {
  aiScore: number;
  confidenceScore: number;
  relevanceScore: number;
  sourceQualityScore: number;
  publishedMs: number;
};

const categoryKeywords: Record<BriefingCategory, string[]> = {
  omg: [
    "attack",
    "backdoor",
    "ban",
    "breach",
    "crisis",
    "departing",
    "exit",
    "hack",
    "leak",
    "lawsuit",
    "leaving",
    "lock-in",
    "molotov",
    "nerfing",
    "risk",
    "scam",
    "shooting",
    "shots",
    "threat",
    "violence",
    "warning",
  ],
  lol: [
    "bizarre",
    "chatbot",
    "clown",
    "dairy queen",
    "dating",
    "debugging",
    "drive-thru",
    "fail",
    "failure",
    "gadget",
    "lost",
    "funny",
    "human",
    "imposter",
    "joke",
    "meme",
    "nerfing",
    "oops",
    "orb",
    "poetry",
    "ridiculous",
    "strange",
    "struggling",
    "tinder",
    "verify",
    "weird",
    "wild",
    "zoom",
  ],
  fyi: [
    "agent",
    "ai",
    "anthropic",
    "chatbot",
    "claude",
    "gemini",
    "google",
    "gpt",
    "model",
    "openai",
    "prompt",
  ],
};

const highSignalKeywords = [
  ...categoryKeywords.omg,
  ...categoryKeywords.lol,
  ...categoryKeywords.fyi,
  "chip",
  "data",
  "enterprise",
  "policy",
  "robot",
  "safety",
  "security",
  "startup",
  "tool",
];

const aiKeywords = [
  "agent",
  "ai",
  "anthropic",
  "artificial intelligence",
  "chatbot",
  "claude",
  "gemini",
  "gpt",
  "llm",
  "openai",
  "prompt",
  "reasoning",
];

const businessKeywords = [
  "acquisition",
  "deal",
  "enterprise",
  "funding",
  "launch",
  "market",
  "platform",
  "pricing",
  "product",
  "raises",
  "startup",
  "valuation",
];

const policyKeywords = [
  "ban",
  "court",
  "fcc",
  "government",
  "law",
  "lawsuit",
  "policy",
  "regulation",
  "senator",
  "uk",
];

const securityKeywords = [
  "attack",
  "backdoor",
  "breach",
  "cyber",
  "hack",
  "malware",
  "risk",
  "safety",
  "scam",
  "security",
  "threat",
];

const strongOmgKeywords = [
  "attack",
  "backdoor",
  "breach",
  "hack",
  "lawsuit",
  "lock-in",
  "molotov",
  "scam",
  "shooting",
  "shots",
  "threat",
  "violence",
];

const stopWords = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "for",
  "from",
  "in",
  "into",
  "is",
  "it",
  "its",
  "of",
  "on",
  "or",
  "says",
  "the",
  "to",
  "with",
]);

const clusterStopWords = new Set([
  ...stopWords,
  "after",
  "about",
  "again",
  "against",
  "could",
  "from",
  "have",
  "into",
  "just",
  "latest",
  "launch",
  "launches",
  "launched",
  "more",
  "new",
  "news",
  "over",
  "report",
  "reports",
  "this",
  "that",
  "their",
  "they",
  "will",
  "your",
]);

const clusterEntities = [
  "anthropic",
  "claude",
  "cloudflare",
  "codex",
  "figma",
  "gemini",
  "google",
  "gpt",
  "grok",
  "hugging face",
  "meta",
  "microsoft",
  "mistral",
  "nvidia",
  "openai",
  "perplexity",
  "salesforce",
  "sam altman",
  "sora",
  "tinder",
  "vercel",
  "world",
  "xai",
  "zoom",
];

const clusterTopics = [
  "agent",
  "approval",
  "benchmark",
  "browser",
  "chip",
  "coding",
  "cyber",
  "data center",
  "design",
  "enterprise",
  "funding",
  "identity",
  "image",
  "inference",
  "model",
  "permission",
  "policy",
  "prompt",
  "research",
  "security",
  "video",
  "workflow",
];

function articleId(article: RSSArticle): string {
  const publishedAt = article.pubDate instanceof Date ? article.pubDate : new Date(article.pubDate);
  return createHash("sha256")
    .update(`${article.source}-${article.link}-${publishedAt.toISOString()}`)
    .digest("hex")
    .slice(0, 16);
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function sentenceChunks(text: string): string[] {
  const protectedText = text.replace(/(\d)\.(\d)/g, "$1__DOT__$2");

  return (
    protectedText
      .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
      ?.map((sentence) => sentence.replace(/__DOT__/g, ".").trim())
      .filter(Boolean) ?? []
  );
}

function cleanPlainText(text: string): string {
  const compacted = decodeHtmlEntities(text)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\.{3,}\s*(Source)?\b/gi, ".")
    .replace(/\s+Source$/i, "")
    .trim();

  const protectedText = compacted.replace(/(\d)\.(\d)/g, "$1__DOT__$2");
  const seen = new Set<string>();
  const dedupedSentences = sentenceChunks(protectedText).filter((sentence) => {
    const key = sentence.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

    if (!key || seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  }).map((sentence) => sentence.replace(/__DOT__/g, "."));

  return dedupedSentences.length > 0 ? dedupedSentences.join(" ") : compacted;
}

function compactText(text: string, maxLength: number): string {
  const compacted = cleanPlainText(text);

  if (compacted.length <= maxLength) {
    return compacted;
  }

  const clipped = compacted.slice(0, maxLength - 3);
  const sentenceEnd = Math.max(clipped.lastIndexOf(". "), clipped.lastIndexOf("! "), clipped.lastIndexOf("? "));

  if (sentenceEnd > maxLength * 0.45) {
    return clipped.slice(0, sentenceEnd + 1).trim();
  }

  const wordEnd = clipped.lastIndexOf(" ");
  return clipped.slice(0, wordEnd > 0 ? wordEnd : clipped.length).trim();
}

function summaryParagraph(text: string, fallback: string, maxLength = 360): string {
  const compacted = cleanPlainText(text || fallback);
  const sentences = sentenceChunks(compacted);
  let paragraph = "";

  for (const sentence of sentences) {
    const nextParagraph = `${paragraph} ${sentence}`.trim();

    if (nextParagraph.length <= maxLength || paragraph.length < 120) {
      paragraph = nextParagraph;
      continue;
    }

    break;
  }

  return paragraph || compactText(fallback, maxLength);
}

function keywordHits(text: string, keywords: string[]): number {
  return keywords.filter((keyword) => {
    const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escapedKeyword}([^a-z0-9]|$)`, "i").test(text);
  }).length;
}

function aiSignalScore(text: string): number {
  const strongAiKeywords = aiKeywords.filter((keyword) => keyword !== "ai");
  const strongHits = keywordHits(text, strongAiKeywords);
  const standaloneAiHit = keywordHits(text, ["ai"]);
  const contextualAiHit = /\bai[- ](agent|benchmark|chip|code|data|generated|image|model|product|safety|skills|tool|workflow)\b/i.test(text)
    ? 1
    : 0;
  const consumerDealHit = /\b(4k|blu-ray|deal|oled|sale|streaming|tv|watch|watches)\b/i.test(text);

  if (consumerDealHit && strongHits === 0 && contextualAiHit === 0) {
    return 0;
  }

  return strongHits + contextualAiHit + Math.min(standaloneAiHit, contextualAiHit);
}

function categorizeArticle(article: RSSArticle): BriefingCategory {
  const text = `${article.title} ${article.summary}`.toLowerCase();
  const scores = {
    omg: keywordHits(text, categoryKeywords.omg),
    lol: keywordHits(text, categoryKeywords.lol),
    fyi: keywordHits(text, categoryKeywords.fyi),
  };

  if (
    /stage-three|rogue ai agent|supply-chain breach|unauthorized|sensitive data/.test(text) ||
    /nanoclaw|keys to the kingdom|delete all|approval dialogs|raw api keys|broad permissions/.test(text) ||
    /claude design|challenges figma/.test(text) ||
    (/(leaving|exit|departing|shuts down|folds|side quest|gave up)/.test(text) &&
      /(openai|sora|peebles|weil)/.test(text)) ||
    (/(trump|government|national security|good graces|radical left)/.test(text) &&
      /(anthropic|openai|ai)/.test(text))
  ) {
    return "omg";
  }

  if (/headless 360|salesforce|train-to-test|gpt-rosalind|nvidia dynamo|cloudflare agent cloud/.test(text)) {
    return "fyi";
  }

  if (
    /\b(orb|tinder|dating|date|zoom|imposters)\b|verify humans|identity-verifying|poetry camera|bad ai poetry|drive-thru|dairy queen|fast food|charming gadget/.test(
      text
    )
  ) {
    return "lol";
  }

  if (keywordHits(text, strongOmgKeywords) > 0) {
    return "omg";
  }

  if (scores.lol >= 2) {
    return "lol";
  }

  if (scores.lol > 0 && scores.lol > scores.omg) {
    return "lol";
  }

  if (scores.omg >= 2 && scores.omg >= scores.lol) {
    return "omg";
  }

  return "fyi";
}

function hypeScore(
  article: RSSArticle,
  category: BriefingCategory,
  relevanceScore: number,
  articleAgeHours: number
): 1 | 2 | 3 | 4 | 5 {
  const text = `${article.title} ${article.summary}`.toLowerCase();
  let score = 1;

  if (category === "omg") score += 2;
  if (category === "lol") score += 1;
  if (relevanceScore >= 3) score += 1;
  if (keywordHits(text, ["openai", "anthropic", "google", "microsoft", "security", "lawsuit"]) > 0) score += 1;
  if (articleAgeHours <= 8) score += 1;

  return Math.min(5, Math.max(1, score)) as 1 | 2 | 3 | 4 | 5;
}

function whyItMatters(article: RSSArticle, category: BriefingCategory): string {
  const text = `${article.title} ${article.summary}`.toLowerCase();

  if (
    text.includes("stage-three") ||
    text.includes("rogue ai agent") ||
    text.includes("supply-chain breach") ||
    text.includes("identity check") ||
    text.includes("unauthorized")
  ) {
    return "Agent security is leaving the slide deck and turning into a production permission problem.";
  }

  if (text.includes("lock-in") || text.includes("vendor")) {
    return "The drama is control: enterprises get speed now, but the bill may be paid in dependency later.";
  }

  if (text.includes("nerfing") || text.includes("performance degradation")) {
    return "When users think a flagship model got worse, trust becomes the product feature everyone notices.";
  }

  if (text.includes("molotov") || text.includes("shots") || text.includes("violence") || text.includes("attack")) {
    return "AI anxiety has crossed from comment-section noise into real-world danger, which changes the stakes fast.";
  }

  if (text.includes("image model") || text.includes("text-to-image")) {
    return "Cheaper generation tools move AI images closer to everyday production, not just demos.";
  }

  if (text.includes("orb") || text.includes("world id") || text.includes("verify humans") || text.includes("identity-verifying")) {
    if (category === "lol") {
      return "The ridiculous part is the signal: proving you are human is becoming app plumbing, even for dating boosts and meeting badges.";
    }

    return "The identity layer is becoming part of the AI story: proving who is human now has product consequences.";
  }

  if (text.includes("sora") || text.includes("side quests") || text.includes("leaving")) {
    return "The drama is focus: even the biggest AI labs are choosing which shiny products survive the enterprise pivot.";
  }

  if (text.includes("drive-thru") || text.includes("dairy queen") || text.includes("fast food")) {
    return "AI is hitting the most ordinary parts of life now, which is funny until the bot starts optimizing your lunch order.";
  }

  if (text.includes("poetry camera") || text.includes("bad ai poetry")) {
    return "The toy is the point: AI gadgets keep proving charm and nonsense can ship in the same little box.";
  }

  if (text.includes("debugging") || text.includes("debug") || text.includes("production bugs")) {
    return "The joke writes itself: AI can ship code faster, then humans still get paged when it breaks.";
  }

  if (text.includes("valuation") || text.includes("funding") || text.includes("$")) {
    return "The money trail shows where the AI race is turning from product hype into infrastructure pressure.";
  }

  if (text.includes("data center") || text.includes("datacenter")) {
    return "AI ambition keeps becoming a power, land, and infrastructure story with a software logo on top.";
  }

  if (text.includes("skills") || text.includes("prompt")) {
    return "Reusable prompts are turning AI from a chat box into workflow muscle memory.";
  }

  if (category === "omg") {
    return "This is where AI risk, power, money, or trust stops being abstract.";
  }

  if (category === "lol") {
    return "The absurd edge cases reveal what the industry is still pretending is normal.";
  }

  if (text.includes("agent") || text.includes("prompt")) {
    return "Agent and workflow changes shape how people actually use AI at work.";
  }

  if (text.includes("security") || text.includes("risk")) {
    return "Security is becoming the credibility test for the next wave of AI products.";
  }

  return "This points to where AI products, policy, or adoption may move next.";
}

function categoryTwist(category: BriefingCategory, article: RSSArticle): string {
  const angle = whyItMatters(article, category);
  const text = `${article.title} ${article.summary}`.toLowerCase();

  if (category === "omg") {
    return `${angle} Watch the tension: who gets power, who takes the risk, and who has to trust the result.`;
  }

  if (category === "lol") {
    if (text.includes("orb") || text.includes("world id") || text.includes("tinder") || text.includes("zoom")) {
      return `${angle} The LOL is the product logic: dating boosts, meeting trust, and biometric proof are suddenly part of the same weird stack.`;
    }

    if (text.includes("drive-thru") || text.includes("dairy queen") || text.includes("fast food")) {
      return `${angle} The LOL is the upsell: AI is not just answering questions, it is learning how to ask if you want fries with that.`;
    }

    if (text.includes("poetry camera") || text.includes("bad ai poetry")) {
      return `${angle} The LOL is that the camera's big trick is not taking the picture, but turning the moment into machine-written verse.`;
    }

    return `${angle} The funny part is also the signal: AI keeps turning polished plans into very public stress tests.`;
  }

  if (text.includes("skills") || text.includes("prompt")) {
    return "The FYI is habit formation: prompts are starting to look less like one-off chats and more like reusable shortcuts for the AI web.";
  }

  if (text.includes("image model") || text.includes("text-to-image")) {
    return "The FYI is production pressure: image generation keeps getting cheaper, faster, and harder for teams to dismiss as a toy.";
  }

  if (text.includes("orb") || text.includes("world id") || text.includes("verify humans") || text.includes("identity-verifying")) {
    return "The FYI is identity: AI is making more apps care about proof-of-human signals, even in places that used to feel very low-stakes.";
  }

  if (text.includes("sora") || text.includes("side quests") || text.includes("leaving")) {
    return "The FYI is focus: OpenAI is trimming the shiny side quests and pointing more energy at coding, enterprise, and work that can pay back faster.";
  }

  if (text.includes("security") || text.includes("cyber") || text.includes("compromise")) {
    return "The FYI is trust: every AI platform now has to prove it can move fast without making security the punchline.";
  }

  if (text.includes("data center") || text.includes("datacenter") || text.includes("gpu")) {
    return "The FYI is infrastructure: the AI race keeps turning into a very physical fight over chips, power, buildings, and deployment speed.";
  }

  return `${angle} The useful read is what changes for builders, teams, and anyone trying to use the tools without the fog machine.`;
}

function tutorialNoiseScore(text: string): number {
  let penalty = 0;

  if (/\b(tutorial|guide|how to|implementation|notebook|walkthrough|coding implementation)\b/i.test(text)) {
    penalty += 2;
  }

  if (/\b(finetuning|fine-tuning|quantized|reranker|embedding|sentence transformers|workflow)\b/i.test(text)) {
    penalty += 1;
  }

  if (/\b(e-commerce conversational agents|synthetic personas|atomistic simulation)\b/i.test(text)) {
    penalty += 1;
  }

  return penalty;
}

function originalReportingBonus(article: RSSArticle, text: string): number {
  const quality = sourceQuality(article.source, article.link);
  let bonus = quality.originality >= 4 ? 2 : quality.originality >= 3 ? 1 : 0;

  if (/\b(exclusive|reportedly|survey|investigation|lawsuit|confirmed|announced|launched|unveiled)\b/i.test(text)) {
    bonus += 1;
  }

  if (quality.kind === "official" && /\b(announced|launched|released|introducing|new)\b/i.test(text)) {
    bonus += 1;
  }

  return Math.min(4, bonus);
}

function articleSourceQualityScore(article: RSSArticle, aiScore: number): number {
  const text = `${article.title} ${article.summary}`;
  const quality = sourceQuality(article.source, article.link);
  const baseScore = sourceQualityScore(article.source, article.link);
  const reportingBonus = originalReportingBonus(article, text);
  const tutorialPenalty = tutorialNoiseScore(text);
  const weakAggregatorPenalty = quality.kind === "aggregator" && aiScore < 3 ? 3 : 0;

  return Math.max(0, baseScore + reportingBonus - tutorialPenalty - weakAggregatorPenalty);
}

function linkConfidenceScore(source: string, link: string): number {
  let score = 0;
  const access = sourceAccess(source, link);

  if (isOfficialSource(source, link)) {
    score += 3;
  } else if (isTrustedSource(source, link)) {
    score += 2;
  } else if (isWeakSource(source, link)) {
    score -= 1;
  }

  if (access.status === "open") {
    score += 1;
  } else if (access.status === "metered") {
    score += 0.5;
  } else if (access.status === "login") {
    score -= 0.5;
  }

  return score;
}

function confidenceScore(item: Pick<ScoredArticle, "source" | "link" | "relatedLinks" | "sourceQualityScore">): number {
  const evidenceLinks = [
    { source: item.source, link: item.link },
    ...item.relatedLinks.map((relatedLink) => ({ source: relatedLink.source, link: relatedLink.link })),
  ];
  const uniqueEvidenceLinks = evidenceLinks.filter(
    (evidenceLink, index) =>
      evidenceLinks.findIndex(
        (candidate) => candidate.source === evidenceLink.source || normalizedLink(candidate.link) === normalizedLink(evidenceLink.link)
      ) === index
  );
  const corroborationCount = Math.max(0, uniqueEvidenceLinks.length - 1);
  const trustedCount = uniqueEvidenceLinks.filter((link) => isTrustedSource(link.source, link.link)).length;
  const officialCount = uniqueEvidenceLinks.filter((link) => isOfficialSource(link.source, link.link)).length;
  const weakCount = uniqueEvidenceLinks.filter((link) => isWeakSource(link.source, link.link)).length;
  const evidenceScore = uniqueEvidenceLinks.reduce(
    (score, evidenceLink) => score + linkConfidenceScore(evidenceLink.source, evidenceLink.link),
    0
  );

  let score = Math.round(item.sourceQualityScore / 3) + evidenceScore;

  if (corroborationCount > 0) {
    score += Math.min(3, corroborationCount);
  }

  if (trustedCount >= 2) {
    score += 2;
  } else if (trustedCount === 1) {
    score += 1;
  }

  if (officialCount > 0) {
    score += 2;
  }

  if (weakCount === uniqueEvidenceLinks.length) {
    score -= 3;
  } else if (weakCount > 0 && trustedCount === 0) {
    score -= 2;
  }

  return Math.max(0, Math.min(12, Math.round(score)));
}

function toBriefingItem(article: RSSArticle): ScoredArticle {
  const text = `${article.title} ${article.summary}`.toLowerCase();
  const category = categorizeArticle(article);
  const aiScore = aiSignalScore(text) + sourceAiBias(article.source, article.link);
  const qualityScore = articleSourceQualityScore(article, aiScore);
  const relevanceScore = keywordHits(text, highSignalKeywords);
  const businessScore = keywordHits(text, businessKeywords);
  const policyScore = keywordHits(text, policyKeywords);
  const securityScore = keywordHits(text, securityKeywords);
  const publishedAt = article.pubDate instanceof Date ? article.pubDate : new Date(article.pubDate);
  const ageHours = Math.max(0, (Date.now() - publishedAt.getTime()) / 3600000);
  const recencyScore = Math.max(0, 8 - Math.floor(ageHours / 6));

  return {
    id: articleId(article),
    title: compactText(article.title, 120),
    summary: compactText(article.summary || article.title, 520),
    brief: [
      summaryParagraph(article.summary, article.title),
      categoryTwist(category, article),
    ],
    whyItMatters: whyItMatters(article, category),
    source: article.source,
    link: article.link,
    accessStatus: sourceAccess(article.source, article.link).status,
    image: article.image,
    category,
    hypeScore: hypeScore(article, category, relevanceScore, ageHours),
    publishedAt: publishedAt.toISOString(),
    relatedLinks: [],
    aiScore,
    confidenceScore: 0,
    relevanceScore: relevanceScore + businessScore + policyScore + securityScore + recencyScore,
    sourceQualityScore: qualityScore,
    publishedMs: publishedAt.getTime(),
  };
}

function storyRankScore(item: ScoredArticle): number {
  return item.aiScore * 4 + item.confidenceScore * 3 + item.sourceQualityScore * 2 + item.relevanceScore + item.hypeScore;
}

function chooseFeatured(items: ScoredArticle[], category: BriefingCategory, usedIds: Set<string>): BriefingItem | null {
  const directMatch = items.find((item) => item.category === category && !usedIds.has(item.id));

  if (directMatch) {
    usedIds.add(directMatch.id);
    return stripScore(directMatch);
  }

  const fallback = items.find((item) => !usedIds.has(item.id) && item.relevanceScore > 0);

  if (!fallback) {
    return null;
  }

  usedIds.add(fallback.id);
  return stripScore({ ...fallback, category });
}

function titleTokens(title: string): Set<string> {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !clusterStopWords.has(word));

  return new Set(words);
}

function tokenOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) {
    return 0;
  }

  const shared = Array.from(a).filter((token) => b.has(token)).length;
  return shared / Math.min(a.size, b.size);
}

function titleSimilarity(a: string, b: string): number {
  const aTokens = titleTokens(a);
  const bTokens = titleTokens(b);

  return tokenOverlap(aTokens, bTokens);
}

function hasSimilarSelectedTitle(item: ScoredArticle, selected: ScoredArticle[]): boolean {
  return selected.some((selectedItem) => titleSimilarity(item.title, selectedItem.title) >= 0.5);
}

function normalizedLink(link: string): string {
  try {
    const url = new URL(link);
    url.hash = "";
    url.search = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return link.replace(/[?#].*$/, "").replace(/\/$/, "");
  }
}

function hasSameSelectedLink(item: ScoredArticle, selected: ScoredArticle[]): boolean {
  const itemLink = normalizedLink(item.link);
  return selected.some((selectedItem) => normalizedLink(selectedItem.link) === itemLink);
}

function canSelectItem(
  item: ScoredArticle,
  selected: ScoredArticle[],
  usedSources: Set<string>,
  usedSourceFamilies: Map<string, number>,
  options: { preferSourceVariety?: boolean; enforceFamilyCap?: boolean } = {}
): boolean {
  const preferSourceVariety = options.preferSourceVariety ?? false;
  if (selected.some((selectedItem) => selectedItem.id === item.id)) {
    return false;
  }

  if (preferSourceVariety && selected.length < 4 && usedSources.has(item.source)) {
    return false;
  }

  if (hasSameSelectedLink(item, selected)) {
    return false;
  }

  if (hasSimilarSelectedTitle(item, selected)) {
    return false;
  }

  const family = sourceFamily(item.source, item.link);
  const familyCount = usedSourceFamilies.get(family) ?? 0;

  if (preferSourceVariety && selected.length < 8 && familyCount > 0) {
    return false;
  }

  if ((options.enforceFamilyCap ?? false) && selected.length < 24 && familyCount >= 2) {
    return false;
  }

  return true;
}

function storyClusterKey(item: ScoredArticle): string | null {
  const text = `${item.title} ${item.summary}`.toLowerCase();

  if (text.includes("sora") && (text.includes("peebles") || text.includes("weil") || text.includes("side quest"))) {
    return "openai-sora-exits";
  }

  if ((text.includes("world") || text.includes("orb")) && /tinder|zoom|verify|human|identity/.test(text)) {
    return "world-human-verification";
  }

  if (text.includes("gpt-rosalind") || (text.includes("rosalind") && text.includes("life sciences"))) {
    return "openai-gpt-rosalind";
  }

  if (text.includes("trusted access") || text.includes("gpt-5.4-cyber") || text.includes("cyber defense")) {
    return "openai-cyber-access";
  }

  return null;
}

function keywordMatches(text: string, keywords: string[]): Set<string> {
  return new Set(keywords.filter((keyword) => text.includes(keyword)));
}

function isSameStoryIdea(item: ScoredArticle, selectedItem: ScoredArticle): boolean {
  const itemKnownClusterKey = storyClusterKey(item);
  const selectedKnownClusterKey = storyClusterKey(selectedItem);

  if (itemKnownClusterKey !== null && itemKnownClusterKey === selectedKnownClusterKey) {
    return true;
  }

  const itemText = `${item.title} ${item.summary}`.toLowerCase();
  const selectedText = `${selectedItem.title} ${selectedItem.summary}`.toLowerCase();
  const itemEntities = keywordMatches(itemText, clusterEntities);
  const selectedEntities = keywordMatches(selectedText, clusterEntities);
  const itemTopics = keywordMatches(itemText, clusterTopics);
  const selectedTopics = keywordMatches(selectedText, clusterTopics);
  const entityOverlap = tokenOverlap(itemEntities, selectedEntities);
  const topicOverlap = tokenOverlap(itemTopics, selectedTopics);
  const titleOverlap = titleSimilarity(item.title, selectedItem.title);

  if (entityOverlap >= 1 && topicOverlap >= 1 && titleOverlap >= 0.36) {
    return true;
  }

  if (entityOverlap >= 0.5 && topicOverlap >= 0.5 && titleOverlap >= 0.48) {
    return true;
  }

  return false;
}

function cloneScoredArticle(item: ScoredArticle): ScoredArticle {
  return {
    ...item,
    relatedLinks: item.relatedLinks.map((relatedLink) => ({ ...relatedLink })),
  };
}

function hasRelatedLink(target: ScoredArticle, source: string, link: string): boolean {
  const itemLink = normalizedLink(link);

  return (
    normalizedLink(target.link) === itemLink ||
    target.source === source ||
    target.relatedLinks.some(
      (relatedLink) => normalizedLink(relatedLink.link) === itemLink || relatedLink.source === source
    )
  );
}

function addRelatedLink(target: ScoredArticle, sourceLink: BriefingSourceLink): boolean {
  if (hasRelatedLink(target, sourceLink.source, sourceLink.link) || target.relatedLinks.length >= 8) {
    return false;
  }

  target.relatedLinks.push({
    ...sourceLink,
    accessStatus: sourceLink.accessStatus ?? sourceAccess(sourceLink.source, sourceLink.link).status,
  });

  return true;
}

function sourceLinkFromItem(item: ScoredArticle): BriefingSourceLink {
  return {
    title: item.title,
    source: item.source,
    link: item.link,
    accessStatus: sourceAccess(item.source, item.link).status,
  };
}

function shouldClusterStories(item: ScoredArticle, selectedItem: ScoredArticle): boolean {
  const itemLink = normalizedLink(item.link);
  const selectedLink = normalizedLink(selectedItem.link);
  const duplicateTitle = titleSimilarity(item.title, selectedItem.title) >= 0.65;
  const knownCluster =
    storyClusterKey(item) !== null && storyClusterKey(item) === storyClusterKey(selectedItem);
  const sameIdeaAcrossSources = item.source !== selectedItem.source && isSameStoryIdea(item, selectedItem);

  return itemLink === selectedLink || duplicateTitle || knownCluster || sameIdeaAcrossSources;
}

function mergeStoryCluster(members: ScoredArticle[]): ScoredArticle {
  const sortedMembers = [...members].sort((a, b) => {
    const scoreDiff = storyRankScore(b) - storyRankScore(a);

    if (scoreDiff !== 0) {
      return scoreDiff;
    }

    return b.publishedMs - a.publishedMs;
  });
  const representative = cloneScoredArticle(sortedMembers[0]);

  for (const member of sortedMembers.slice(1)) {
    if (!representative.image && member.image) {
      representative.image = member.image;
    }

    addRelatedLink(representative, sourceLinkFromItem(member));

    for (const relatedLink of member.relatedLinks) {
      addRelatedLink(representative, relatedLink);
    }
  }

  representative.hypeScore = Math.max(...members.map((member) => member.hypeScore)) as ScoredArticle["hypeScore"];
  representative.relevanceScore = Math.max(...members.map((member) => member.relevanceScore));
  representative.sourceQualityScore = Math.max(...members.map((member) => member.sourceQualityScore));
  representative.confidenceScore = confidenceScore(representative);

  return representative;
}

function clusterStoryStacks(items: ScoredArticle[]): ScoredArticle[] {
  const clusters: ScoredArticle[][] = [];

  for (const item of items) {
    const matchingCluster = clusters.find((cluster) =>
      cluster.some((clusterItem) => shouldClusterStories(item, clusterItem))
    );

    if (matchingCluster) {
      matchingCluster.push(cloneScoredArticle(item));
      continue;
    }

    clusters.push([cloneScoredArticle(item)]);
  }

  return clusters
    .map(mergeStoryCluster)
    .sort((a, b) => {
      const scoreDiff = storyRankScore(b) - storyRankScore(a);

      if (scoreDiff !== 0) {
        return scoreDiff;
      }

      return b.publishedMs - a.publishedMs;
    });
}

function addRelatedIfMatching(item: ScoredArticle, selected: ScoredArticle[]): boolean {
  const match = selected.find((selectedItem) => shouldClusterStories(item, selectedItem));

  if (!match) {
    return false;
  }

  addRelatedLink(match, sourceLinkFromItem(item));
  return true;
}

function pushItem(
  item: ScoredArticle,
  selected: ScoredArticle[],
  usedSources: Set<string>,
  usedSourceFamilies: Map<string, number>,
  options: { preferSourceVariety?: boolean; enforceFamilyCap?: boolean } = {}
): boolean {
  if (addRelatedIfMatching(item, selected)) {
    return false;
  }

  if (!canSelectItem(item, selected, usedSources, usedSourceFamilies, options)) {
    return false;
  }

  selected.push(item);
  usedSources.add(item.source);
  const family = sourceFamily(item.source, item.link);
  usedSourceFamilies.set(family, (usedSourceFamilies.get(family) ?? 0) + 1);
  return true;
}

function pushNextCategory(
  category: BriefingCategory,
  items: ScoredArticle[],
  selected: ScoredArticle[],
  usedSources: Set<string>,
  usedSourceFamilies: Map<string, number>
): boolean {
  for (const item of items) {
    if (item.category !== category) {
      continue;
    }

    if (
      pushItem(item, selected, usedSources, usedSourceFamilies, {
        preferSourceVariety: selected.length < 4,
        enforceFamilyCap: true,
      })
    ) {
      return true;
    }
  }

  return false;
}

function selectTopStories(items: ScoredArticle[], maxItems = 80): BriefingItem[] {
  const selected: ScoredArticle[] = [];
  const usedSources = new Set<string>();
  const usedSourceFamilies = new Map<string, number>();
  const leadCandidate =
    items.find((item) => item.category === "omg" && item.hypeScore >= 4) ??
    items.find((item) => item.category === "lol" && item.hypeScore >= 3) ??
    items[0];

  if (leadCandidate) {
    pushItem(leadCandidate, selected, usedSources, usedSourceFamilies);
  }

  const categoryCycle: BriefingCategory[] = ["omg", "lol", "fyi", "lol", "omg", "fyi"];
  const balancedTarget = Math.min(maxItems, 36);
  let cycleIndex = 0;
  let stalledCycles = 0;

  while (selected.length < balancedTarget && stalledCycles < categoryCycle.length * 2) {
    const category = categoryCycle[cycleIndex % categoryCycle.length];
    const added = pushNextCategory(category, items, selected, usedSources, usedSourceFamilies);

    stalledCycles = added ? 0 : stalledCycles + 1;
    cycleIndex += 1;
  }

  for (const item of items) {
    if (selected.length === maxItems) break;
    pushItem(item, selected, usedSources, usedSourceFamilies);
  }

  return selected.map(stripScore);
}

function stripScore(item: ScoredArticle): BriefingItem {
  const { aiScore, confidenceScore, relevanceScore, sourceQualityScore, publishedMs, ...briefingItem } = item;
  void aiScore;
  void confidenceScore;
  void relevanceScore;
  void sourceQualityScore;
  void publishedMs;

  return {
    ...briefingItem,
    accessStatus: briefingItem.accessStatus ?? sourceAccess(briefingItem.source, briefingItem.link).status,
    relatedLinks: briefingItem.relatedLinks
      .map((relatedLink) => ({
        ...relatedLink,
        accessStatus: relatedLink.accessStatus ?? sourceAccess(relatedLink.source, relatedLink.link).status,
      }))
      .sort(compareSourceAccess),
  };
}

function nextDropAt(now: Date): Date {
  const next = new Date(now);
  const nextHour = now.getHours() - (now.getHours() % 2) + 2;

  if (nextHour >= 24) {
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 0, 0);
    return next;
  }

  next.setHours(nextHour, 0, 0, 0);
  return next;
}

function uniqueSources(items: BriefingItem[], maxSources = 3): string[] {
  return Array.from(new Set(items.map((item) => item.source))).slice(0, maxSources);
}

function sourceRollcall(sources: string[]): string {
  if (sources.length === 0) {
    return "the current stack";
  }

  if (sources.length === 1) {
    return sources[0];
  }

  if (sources.length === 2) {
    return `${sources[0]} and ${sources[1]}`;
  }

  if (sources.length === 3) {
    return `${sources[0]}, ${sources[1]}, and ${sources[2]}`;
  }

  return `${sources[0]}, ${sources[1]}, ${sources[2]}, and ${sources.length - 3} more`;
}

function buildTake(topStories: BriefingItem[], filedAt: Date) {
  const [lead] = topStories;
  const takeSources = uniqueSources(topStories, 6);
  const signalCount = topStories.length;
  const sourceCount = new Set(topStories.map((item) => item.source)).size;
  const baseTake = {
    filedAt: filedAt.toISOString(),
    signalCount,
    sourceCount,
    sources: takeSources,
  };

  if (!lead) {
    return {
      ...baseTake,
      headline: "The AI news machine is quiet for the moment",
      body: "No strong signal came through the current feeds. That is useful too: not every cycle deserves a panic, a pivot, or a victory lap.",
    };
  }

  const sample = topStories.slice(0, 8);
  const text = sample.map((item) => `${item.title} ${item.summary} ${item.whyItMatters}`).join(" ").toLowerCase();
  const omgCount = sample.filter((item) => item.category === "omg").length;
  const lolCount = sample.filter((item) => item.category === "lol").length;
  const sampledSources = uniqueSources(sample, 6);
  const rollcall = sourceRollcall(sampledSources);
  const frames = [
    {
      id: "permissions",
      score:
        keywordHits(text, ["agent", "permission", "identity", "security", "breach", "threat", "unauthorized", "supply-chain"]) +
        omgCount,
      headline: "Start here: AI wants the keys",
      body: `Start with the ${lead.source} lead story. The real tension in this drop is control: AI systems are getting closer to accounts, workflows, and company data. Then scroll for the supporting tells: security leaks, orchestration fights, and the places the permission model starts breaking.`,
    },
    {
      id: "money",
      score: keywordHits(text, ["funding", "valuation", "startup", "enterprise", "deal", "market", "revenue", "$", "chip", "compute", "inference"]),
      headline: "Start here: the spend story is taking over",
      body: `Start with the ${lead.source} lead story. The bigger plot underneath this drop is who can afford to keep scaling: chips, cloud contracts, enterprise budgets, and the maintenance bill that shows up after the launch post. Then scroll for the receipts lower in the stack.`,
    },
    {
      id: "product",
      score: keywordHits(text, ["model", "gpt", "claude", "gemini", "sora", "image", "video", "browser", "chrome", "prompt", "skills", "workflow", "tool"]),
      headline: "Start here: AI is becoming default behavior",
      body: `Start with the ${lead.source} lead story. The real hook in this stack is not one flashy model release. It is AI slipping into browsers, tools, defaults, and repeatable habits. Then scroll for the smaller product moves that make the shift feel sticky.`,
    },
    {
      id: "consumer-weirdness",
      score: keywordHits(text, ["orb", "tinder", "dating", "verify", "gadget", "human", "consumer", "identity"]) + lolCount,
      headline: "Start here: the weird stories are doing real work",
      body: `Start with the ${lead.source} lead story. The useful part of this drop is how fast AI keeps leaking into identity, gadgets, verification, and other normal-life surfaces. Then scroll for the side effects: weird UX, public behavior, and the moments the product story turns human.`,
    },
    {
      id: "org-power",
      score: keywordHits(text, ["exit", "depart", "leaving", "executive", "ceo", "side quest", "team", "org", "lab"]) + omgCount,
      headline: "Start here: the org chart is part of the roadmap",
      body: `Start with the ${lead.source} lead story. Executive exits, org resets, and side-quest shutdowns are not background gossip in this stack. They are signals about which bets are being forced back into focus. Then scroll for the pressure points around power and priorities.`,
    },
  ].sort((a, b) => b.score - a.score);

  if (frames[0] && frames[0].score >= 3) {
    return {
      ...baseTake,
      headline: frames[0].headline,
      body: frames[0].body,
    };
  }

  return {
    ...baseTake,
    headline: "Start here: one loud headline is not the whole story",
    body: `Start with the ${lead.source} lead story. Then keep scrolling: ${rollcall} turn this into more than a single spike. The useful read is where the next few tiles start agreeing with each other, even when they look unrelated at first glance.`,
  };
}

export function getCurrentEditionType(now = new Date()): EditionType {
  const hour = now.getHours();
  return hour >= 7 && hour < 22 ? "am" : "pm";
}

export function buildDailyEdition(articles: RSSArticle[], requestedType?: EditionType): DailyEdition {
  const now = new Date();
  const type = requestedType ?? getCurrentEditionType(now);
  const scoredItems = articles
    .map((article) => {
      const item = toBriefingItem(article);
      item.confidenceScore = confidenceScore(item);
      return item;
    })
    .sort((a, b) => {
      const scoreDiff = storyRankScore(b) - storyRankScore(a);

      if (scoreDiff !== 0) {
        return scoreDiff;
      }

      return b.publishedMs - a.publishedMs;
    });

  const editionItems = scoredItems.filter((item) => item.aiScore > 0);
  const briefingItems = clusterStoryStacks(editionItems.length > 0 ? editionItems : scoredItems);
  const topStories = selectTopStories(briefingItems);
  const usedIds = new Set<string>();
  const lead = topStories[0] ?? null;
  const take = buildTake(topStories, now);

  return {
    id: `${type}-${now.toISOString().slice(0, 10)}`,
    type,
    label: "Live Drop",
    generatedAt: now.toISOString(),
    nextDropAt: nextDropAt(now).toISOString(),
    take,
    lead,
    topStories,
    omg: chooseFeatured(briefingItems, "omg", usedIds),
    lol: chooseFeatured(briefingItems, "lol", usedIds),
    fyi: chooseFeatured(briefingItems, "fyi", usedIds),
    sources: Array.from(new Set(briefingItems.map((item) => item.source))).sort(),
  };
}
