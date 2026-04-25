import { NextRequest, NextResponse } from "next/server";
import { getCachedArticles } from "@/lib/rss";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const source = searchParams.get('source');
    const limit = searchParams.get('limit');
    
    let articles;
    
    if (source) {
      // Get articles from specific source
      const cachedArticles = await getCachedArticles();
      articles = cachedArticles.filter(article => article.source === source);
    } else if (limit) {
      // Get limited number of latest articles
      const limitNum = parseInt(limit);
      const cachedArticles = await getCachedArticles();
      articles = cachedArticles.slice(0, limitNum);
    } else {
      // Get all cached articles
      articles = await getCachedArticles();
    }
    
    return NextResponse.json({
      success: true,
      articles,
      count: articles.length,
      sources: ['TechCrunch', 'The Verge', 'Ars Technica', 'VentureBeat', 'Wired']
    });
    
  } catch (error) {
    console.error('Error fetching RSS articles:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to fetch RSS articles',
        articles: [],
        count: 0
      },
      { status: 500 }
    );
  }
}
