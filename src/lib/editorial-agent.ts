import { fetchArticleContexts, type ArticleContext } from "./article-context";
import { BriefingItem, DailyEdition } from "./edition";
import { getCachedStoryBrief, setCachedStoryBrief } from "./story-brief-cache";
import { generateText, hasRemoteLlm } from "./llm";

interface AgentBrief {
  id: string;
  title: string;
  brief: string[];
  whyItMatters: string;
}

type AgentBriefResponse = AgentBrief;

const agentEditionCache = new Map<string, DailyEdition>();

function cacheKey(edition: DailyEdition): string {
  return `${edition.id}:${edition.topStories.map((item) => item.id).join(",")}`;
}

function compactForPrompt(item: BriefingItem, context?: { text: string }) {
  return {
    id: item.id,
    category: item.category.toUpperCase(),
    source: item.source,
    title: item.title,
    rssSummary: item.summary,
    articleContext: context?.text ?? null,
    extractionStatus: item.extractionStatus ?? null,
    canonicalUrl: item.canonicalUrl ?? null,
    publishedAt: item.publishedAt,
  };
}

function extractBrief(content: string): AgentBrief {
  const parsed = JSON.parse(content) as AgentBriefResponse;

  if (!parsed || typeof parsed !== "object" || typeof parsed.id !== "string") {
    throw new Error("Editorial agent JSON did not include a valid story brief.");
  }

  return parsed;
}

function normalizeBrief(brief: unknown): string[] {
  if (!Array.isArray(brief)) {
    return [];
  }

  return brief
    .filter((paragraph): paragraph is string => typeof paragraph === "string")
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 3);
}

function sanitizeAgentBrief(item: BriefingItem, brief: AgentBrief): AgentBrief | null {
  const briefParagraphs = normalizeBrief(brief.brief);

  if (briefParagraphs.length === 0) {
    return null;
  }

  return {
    id: item.id,
    title: typeof brief.title === "string" && brief.title.trim() ? brief.title.trim() : item.title,
    brief: briefParagraphs,
    whyItMatters:
      typeof brief.whyItMatters === "string" && brief.whyItMatters.trim()
        ? brief.whyItMatters.trim()
        : item.whyItMatters,
  };
}

function applyBriefs(edition: DailyEdition, briefs: AgentBrief[]): DailyEdition {
  const briefsById = new Map(briefs.map((brief) => [brief.id, brief]));

  const enrichItem = (item: BriefingItem | null): BriefingItem | null => {
    if (!item) return null;

    const brief = briefsById.get(item.id);
    if (!brief) return item;

    const briefParagraphs = normalizeBrief(brief.brief);

    return {
      ...item,
      title: typeof brief.title === "string" && brief.title.trim() ? brief.title.trim() : item.title,
      brief: briefParagraphs.length > 0 ? briefParagraphs : item.brief,
      whyItMatters:
        typeof brief.whyItMatters === "string" && brief.whyItMatters.trim()
          ? brief.whyItMatters.trim()
          : item.whyItMatters,
      agentGenerated: true,
    };
  };

  const topStories = edition.topStories.map((item) => enrichItem(item) ?? item);
  const lead = enrichItem(edition.lead);

  return {
    ...edition,
    lead,
    topStories,
    take: edition.take,
    omg: enrichItem(edition.omg),
    lol: enrichItem(edition.lol),
    fyi: enrichItem(edition.fyi),
  };
}

function isBetterTitle(currentTitle: string, contextTitle: string): boolean {
  if (!contextTitle || contextTitle.length < 12) {
    return false;
  }

  if (/\b(at|for|with|and|the|to)$/i.test(currentTitle.trim())) {
    return true;
  }

  return contextTitle.length > currentTitle.length && currentTitle.length < 95;
}

function applyArticleContexts(edition: DailyEdition, contexts: Map<string, ArticleContext>): DailyEdition {
  const enrichItem = (item: BriefingItem | null): BriefingItem | null => {
    if (!item) return null;

    const context = contexts.get(item.id);
    if (!context) return item;

    if (context.extractionStatus === "blocked" || context.extractionStatus === "failed") {
      return {
        ...item,
        extractionStatus: context.extractionStatus,
      };
    }

    return {
      ...item,
      title: isBetterTitle(item.title, context.title) ? context.title : item.title,
      link: context.canonicalUrl || item.link,
      canonicalUrl: context.canonicalUrl || item.canonicalUrl,
      image: item.image || context.image,
      publishedAt: context.publishedAt ?? item.publishedAt,
      extractionStatus: context.extractionStatus,
    };
  };

  return {
    ...edition,
    lead: enrichItem(edition.lead),
    topStories: edition.topStories.map((item) => enrichItem(item) ?? item),
    omg: enrichItem(edition.omg),
    lol: enrichItem(edition.lol),
    fyi: enrichItem(edition.fyi),
  };
}

async function createStoryBrief(item: BriefingItem, context?: { text: string }): Promise<AgentBrief | null> {
  const prompt = `You are the editorial agent for omglol.fyi, a focused AI news timeline.

Write one useful story brief from the provided RSS metadata and optional article context. Do not invent facts. Preserve source attribution. If articleContext is null or extractionStatus is blocked, rely only on the RSS summary and metadata.

The brief should read like a clean summary of the linked article with an omglol.fyi twist:
- OMG means stakes, tension, drama, risk, money, power, or trust.
- LOL means absurdity, contradiction, weirdness, or funny industry behavior.
- FYI means practical context, what changed, and what the reader should understand.

Rules:
- Return 2 short paragraphs in "brief".
- Paragraph 1 summarizes what the article says.
- Paragraph 2 adds the ${item.category.toUpperCase()} angle, grounded in the article.
- No section labels like "Why it matters:".
- No generic filler like "this development highlights", "potentially increasing adoption", or "raises concerns" unless the concern is named.
- Use specific nouns from the source material.
- Keep it crisp, useful, and a little sharp without changing the facts.

Return ONLY valid JSON:
{
  "id": "same id",
  "title": "clear headline",
  "brief": ["paragraph one", "paragraph two"],
  "whyItMatters": "one sentence"
}

Item:
${JSON.stringify(compactForPrompt(item, context), null, 2)}`;

  const completion = await generateText("editorial", {
    prompt,
    temperature: 0.35,
    maxTokens: 650,
    json: true,
  });

  const content = completion.text;
  const agentBrief = extractBrief(content);
  return sanitizeAgentBrief(item, agentBrief);
}

export async function enrichEditionWithEditorialAgent(
  edition: DailyEdition,
  options: { contextLimit?: number; limit?: number; refresh?: boolean } = {}
): Promise<DailyEdition> {
  const key = cacheKey(edition);

  if (!options.refresh) {
    const cachedEdition = agentEditionCache.get(key);
    if (cachedEdition) {
      return cachedEdition;
    }
  }

  let contextEdition = edition;
  let articleContexts = new Map<string, ArticleContext>();

  try {
    const contextItems = edition.topStories.slice(0, options.contextLimit ?? 16);
    articleContexts = await fetchArticleContexts(contextItems);
    contextEdition = applyArticleContexts(edition, articleContexts);
  } catch (error) {
    console.warn("Article metadata enrichment failed, continuing with RSS metadata:", error);
  }

  if (!hasRemoteLlm("editorial")) {
    agentEditionCache.set(key, contextEdition);
    return contextEdition;
  }

  const items = contextEdition.topStories.slice(0, options.limit ?? 5);

  if (items.length === 0) {
    return contextEdition;
  }

  const cachedBriefs: AgentBrief[] = [];
  const uncachedItems: BriefingItem[] = [];

  for (const item of items) {
    if (!options.refresh) {
      const cachedBrief = await getCachedStoryBrief(item);
      if (cachedBrief) {
        cachedBriefs.push({
          id: item.id,
          title: cachedBrief.title,
          brief: cachedBrief.brief,
          whyItMatters: cachedBrief.whyItMatters,
        });
        continue;
      }
    }

    uncachedItems.push(item);
  }

  if (uncachedItems.length === 0) {
    const enrichedEdition = applyBriefs(contextEdition, cachedBriefs);
    agentEditionCache.set(key, enrichedEdition);
    return enrichedEdition;
  }

  try {
    const contextItemsById = new Map(contextEdition.topStories.map((item) => [item.id, item]));
    const freshBriefs: AgentBrief[] = [];

    for (const item of uncachedItems) {
      const contextItem = contextItemsById.get(item.id) ?? item;
      const articleContext = articleContexts.get(item.id);
      const brief = await createStoryBrief(
        contextItem,
        articleContext?.extractionStatus === "blocked" ? undefined : articleContext
      );
      if (!brief) continue;

      freshBriefs.push(brief);
      await setCachedStoryBrief(contextItem, {
        title: brief.title,
        brief: brief.brief,
        whyItMatters: brief.whyItMatters,
      });
    }

    const enrichedEdition = applyBriefs(contextEdition, [...cachedBriefs, ...freshBriefs]);

    agentEditionCache.set(key, enrichedEdition);
    return enrichedEdition;
  } catch (error) {
    console.error("Editorial agent failed, returning local edition:", error);
    return applyBriefs(contextEdition, cachedBriefs);
  }
}
