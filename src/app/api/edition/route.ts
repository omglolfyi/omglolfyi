import { NextRequest, NextResponse } from "next/server";
import { buildDailyEdition, EditionType, getCurrentEditionType } from "@/lib/edition";
import { getCachedEdition, setCachedEdition } from "@/lib/edition-cache";
import { enrichEditionWithEditorialAgent } from "@/lib/editorial-agent";
import { getCachedArticles } from "@/lib/rss";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function editionResponse(payload: object) {
  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedType = searchParams.get("type");
    const shouldUseAgent = searchParams.get("agent") === "1";
    const shouldRefreshAgent = searchParams.get("refresh") === "1";

    if (requestedType && requestedType !== "am" && requestedType !== "pm") {
      return NextResponse.json(
        { success: false, error: "Invalid edition type. Use 'am' or 'pm'." },
        { status: 400 }
      );
    }

    const editionType = (requestedType as EditionType | null) ?? getCurrentEditionType();
    const editionDate = new Date().toISOString().slice(0, 10);
    const mode = shouldUseAgent ? "agent" : "local";

    if (!shouldRefreshAgent) {
      const cachedEdition = await getCachedEdition(editionType, editionDate, mode);

      if (cachedEdition) {
        return editionResponse({
          success: true,
          generatedBy: cachedEdition.topStories.some((item) => item.agentGenerated)
            ? "editorial-agent"
            : "local-heuristics",
          agentRequested: shouldUseAgent,
          cached: true,
          scan: {
            cacheStatus: "edition-cache",
            rawArticleCount: null,
            scannedAt: new Date().toISOString(),
            sourceCount: cachedEdition.sources.length,
            topStoryCount: cachedEdition.topStories.length,
          },
          edition: cachedEdition,
        });
      }
    }

    const articles = await getCachedArticles({ refresh: shouldRefreshAgent });
    const localEdition = buildDailyEdition(articles, editionType);
    const edition = shouldUseAgent
      ? await enrichEditionWithEditorialAgent(localEdition, { refresh: shouldRefreshAgent })
      : localEdition;

    await setCachedEdition(edition, mode);

    return editionResponse({
      success: true,
      generatedBy: edition.topStories.some((item) => item.agentGenerated)
        ? "editorial-agent"
        : "local-heuristics",
      agentRequested: shouldUseAgent,
      cached: false,
      scan: {
        cacheStatus: shouldRefreshAgent ? "fresh-rss" : "rss-cache-or-fresh",
        rawArticleCount: articles.length,
        scannedAt: new Date().toISOString(),
        sourceCount: new Set(articles.map((article) => article.source)).size,
        topStoryCount: edition.topStories.length,
      },
      edition,
    });
  } catch (error) {
    console.error("Error building daily edition:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Failed to build daily edition",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
