import { NextRequest, NextResponse } from "next/server";
import { processRSSArticles } from "@/lib/ai-agent";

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
    
    console.log(`Starting comprehensive news generation for ${edition.toUpperCase()} edition...`);
    
    // Process RSS articles through AI agent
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
    console.error('Error in comprehensive news generation:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to generate news',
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
    
    if (!['am', 'pm'].includes(edition)) {
      return NextResponse.json(
        { error: "Invalid edition. Must be 'am' or 'pm'" },
        { status: 400 }
      );
    }
    
    // Get processed content
    const processedContent = await processRSSArticles(edition as 'am' | 'pm');
    
    if (!processedContent) {
      return NextResponse.json({
        success: true,
        edition,
        processedAt: null,
        totalArticles: 0,
        articles: { omg: [], lol: [], fyi: [] },
        message: 'No processed content available. Please run the processing first.'
      });
    }
    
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
    console.error('Error fetching generated news:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to fetch generated news',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
