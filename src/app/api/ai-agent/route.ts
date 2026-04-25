import { NextRequest, NextResponse } from "next/server";
import { processRSSArticles, getProcessedContent, createEditionContentFromRSS } from "@/lib/ai-agent";
import { getCachedArticles } from "@/lib/rss";

type ArticleCategory = 'omg' | 'lol' | 'fyi';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const edition = body.edition || 'pm';
    
    if (!['am', 'pm'].includes(edition)) {
      return NextResponse.json(
        { error: "Invalid edition. Must be 'am' or 'pm'" },
        { status: 400 }
      );
    }
    
    console.log(`Starting AI agent processing for ${edition.toUpperCase()} edition...`);
    
    const processedContent = await processRSSArticles(edition as 'am' | 'pm');
    
    return NextResponse.json({
      success: true,
      edition: processedContent.edition,
      processedAt: processedContent.processedAt,
      totalArticles: processedContent.totalArticles,
      articles: {
        omg: processedContent.articles.omg.map(article => ({
          id: article.id,
          title: article.rewrittenTitle,
          summary: article.rewrittenSummary,
          category: article.category,
          qualityScore: article.qualityScore,
          freshness: article.freshness,
          source: article.source,
          link: article.link,
          image: article.image,
          pubDate: article.pubDate,
          processedAt: article.processedAt
        })),
        lol: processedContent.articles.lol.map(article => ({
          id: article.id,
          title: article.rewrittenTitle,
          summary: article.rewrittenSummary,
          category: article.category,
          qualityScore: article.qualityScore,
          freshness: article.freshness,
          source: article.source,
          link: article.link,
          image: article.image,
          pubDate: article.pubDate,
          processedAt: article.processedAt
        })),
        fyi: processedContent.articles.fyi.map(article => ({
          id: article.id,
          title: article.rewrittenTitle,
          summary: article.rewrittenSummary,
          category: article.category,
          qualityScore: article.qualityScore,
          freshness: article.freshness,
          source: article.source,
          link: article.link,
          image: article.image,
          pubDate: article.pubDate,
          processedAt: article.processedAt
        }))
      }
    });
    
  } catch (error) {
    console.error('Error in AI agent processing:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to process RSS articles',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const edition = searchParams.get('edition') || 'pm';
    const category = searchParams.get('category');
    const shouldRefresh = searchParams.get('refresh') === '1';
    
    if (!['am', 'pm'].includes(edition)) {
      return NextResponse.json(
        { error: "Invalid edition. Must be 'am' or 'pm'" },
        { status: 400 }
      );
    }
    
    let processedContent = getProcessedContent(edition as 'am' | 'pm');
    
    if (!processedContent || shouldRefresh) {
      const articles = await getCachedArticles();
      processedContent = createEditionContentFromRSS(articles, edition as 'am' | 'pm');
    }
    
    if (!processedContent) {
      return NextResponse.json({
        success: true,
        edition,
        processedAt: null,
        totalArticles: 0,
        articles: { omg: [], lol: [], fyi: [] },
        message: 'No processed content available for this edition'
      });
    }
    
    let articles = processedContent.articles;
    
    // Filter by category if specified
    if (category && ['omg', 'lol', 'fyi'].includes(category)) {
      articles = {
        omg: [],
        lol: [],
        fyi: []
      };
      articles[category as ArticleCategory] = processedContent.articles[category as ArticleCategory];
    }
    
    return NextResponse.json({
      success: true,
      edition: processedContent.edition,
      processedAt: processedContent.processedAt,
      totalArticles: processedContent.totalArticles,
      articles: {
        omg: articles.omg.map(article => ({
          id: article.id,
          title: article.rewrittenTitle,
          summary: article.rewrittenSummary,
          category: article.category,
          qualityScore: article.qualityScore,
          freshness: article.freshness,
          source: article.source,
          link: article.link,
          image: article.image,
          pubDate: article.pubDate,
          processedAt: article.processedAt
        })),
        lol: articles.lol.map(article => ({
          id: article.id,
          title: article.rewrittenTitle,
          summary: article.rewrittenSummary,
          category: article.category,
          qualityScore: article.qualityScore,
          freshness: article.freshness,
          source: article.source,
          link: article.link,
          image: article.image,
          pubDate: article.pubDate,
          processedAt: article.processedAt
        })),
        fyi: articles.fyi.map(article => ({
          id: article.id,
          title: article.rewrittenTitle,
          summary: article.rewrittenSummary,
          category: article.category,
          qualityScore: article.qualityScore,
          freshness: article.freshness,
          source: article.source,
          link: article.link,
          image: article.image,
          pubDate: article.pubDate,
          processedAt: article.processedAt
        }))
      }
    });
    
  } catch (error) {
    console.error('Error fetching processed content:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to fetch processed content',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
