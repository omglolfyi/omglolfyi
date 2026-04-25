import { NextRequest, NextResponse } from "next/server";
import { processRSSArticles } from "@/lib/ai-agent";

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return process.env.NODE_ENV !== "production";
  }

  return request.headers.get("authorization") === `Bearer ${cronSecret}`;
}

export async function POST(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    
    const now = new Date();
    const hour = now.getHours();
    
    // Determine which edition to process based on current time
    let edition: 'am' | 'pm';
    if (hour >= 6 && hour < 8) {
      edition = 'am'; // 7am edition (allowing 1 hour window)
    } else if (hour >= 21 && hour < 23) {
      edition = 'pm'; // 10pm edition (allowing 1 hour window)
    } else {
      return NextResponse.json({
        success: false,
        message: 'Not a scheduled processing time. Current hour: ' + hour
      });
    }
    
    console.log(`CRON: Processing ${edition.toUpperCase()} edition at ${now.toISOString()}`);
    
    const processedContent = await processRSSArticles(edition);
    
    // Store the processed content (in a real app, you'd save to database)
    console.log(`CRON: Successfully processed ${processedContent.totalArticles} articles for ${edition.toUpperCase()} edition`);
    
    return NextResponse.json({
      success: true,
      edition: processedContent.edition,
      processedAt: processedContent.processedAt,
      totalArticles: processedContent.totalArticles,
      message: `Successfully processed ${edition.toUpperCase()} edition`,
      breakdown: {
        omg: processedContent.articles.omg.length,
        lol: processedContent.articles.lol.length,
        fyi: processedContent.articles.fyi.length
      }
    });
    
  } catch (error) {
    console.error('CRON: Error processing edition:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to process edition',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

// Manual trigger for testing
export async function GET(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const edition = searchParams.get('edition') as 'am' | 'pm';
    
    if (!edition || !['am', 'pm'].includes(edition)) {
      return NextResponse.json({
        error: 'Please specify edition parameter: ?edition=am or ?edition=pm'
      }, { status: 400 });
    }
    
    console.log(`MANUAL: Processing ${edition.toUpperCase()} edition`);
    
    const processedContent = await processRSSArticles(edition);
    
    return NextResponse.json({
      success: true,
      edition: processedContent.edition,
      processedAt: processedContent.processedAt,
      totalArticles: processedContent.totalArticles,
      message: `Manually processed ${edition.toUpperCase()} edition`,
      breakdown: {
        omg: processedContent.articles.omg.length,
        lol: processedContent.articles.lol.length,
        fyi: processedContent.articles.fyi.length
      }
    });
    
  } catch (error) {
    console.error('MANUAL: Error processing edition:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to process edition',
        message: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
