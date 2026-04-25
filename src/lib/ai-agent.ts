import { RSSArticle } from './rss';
import { generateText, hasRemoteLlm } from './llm';

export interface ProcessedArticle {
  id: string;
  originalTitle: string;
  originalSummary: string;
  rewrittenTitle: string;
  rewrittenSummary: string;
  category: 'omg' | 'lol' | 'fyi';
  qualityScore: number;
  freshness: 'fresh' | 'earlier-today' | 'yesterday';
  source: string;
  link: string;
  image: string | null;
  pubDate: Date;
  processedAt: Date;
  edition: 'am' | 'pm';
}

export interface EditionContent {
  edition: 'am' | 'pm';
  articles: {
    omg: ProcessedArticle[];
    lol: ProcessedArticle[];
    fyi: ProcessedArticle[];
  };
  processedAt: Date;
  totalArticles: number;
}

const processedContentCache: Partial<Record<'am' | 'pm', EditionContent>> = {};
const categories = ['omg', 'lol', 'fyi'] as const;

function appBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_BASE_URL) {
    return process.env.NEXT_PUBLIC_BASE_URL;
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  if (process.env.RAILWAY_PUBLIC_DOMAIN) {
    return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  }

  if (process.env.URL) {
    return process.env.URL;
  }

  if (process.env.DEPLOY_URL) {
    return process.env.DEPLOY_URL;
  }

  return 'http://localhost:3000';
}

// Helper function to generate unique article ID
function generateArticleId(article: RSSArticle): string {
  const articleDate = typeof article.pubDate === 'string' ? new Date(article.pubDate) : article.pubDate;
  const base = `${article.source}-${article.link}-${articleDate.getTime()}`;
  return Buffer.from(base).toString('base64').replace(/[^a-zA-Z0-9]/g, '').substring(0, 16);
}

// Helper function to determine freshness label
function getFreshnessLabel(pubDate: Date | string, editionTime: Date): 'fresh' | 'earlier-today' | 'yesterday' {
  const twentyFourHours = 24 * 60 * 60 * 1000;
  const fortyEightHours = 48 * 60 * 60 * 1000;
  const articleDate = typeof pubDate === 'string' ? new Date(pubDate) : pubDate;
  const diff = editionTime.getTime() - articleDate.getTime();
  
  if (diff <= twentyFourHours) return 'fresh';
  if (diff <= fortyEightHours) return 'earlier-today';
  return 'yesterday';
}

function categorizeArticleLocally(article: RSSArticle): 'omg' | 'lol' | 'fyi' {
  const text = `${article.title} ${article.summary}`.toLowerCase();
  const scores = {
    omg: ['breach', 'attack', 'ban', 'lawsuit', 'warning', 'risk', 'threat', 'backdoor', 'scam', 'leak', 'crisis']
      .filter(keyword => text.includes(keyword)).length,
    lol: ['weird', 'funny', 'meme', 'joke', 'fails', 'wild', 'bizarre', 'strange', 'ridiculous']
      .filter(keyword => text.includes(keyword)).length,
    fyi: ['ai', 'openai', 'anthropic', 'google', 'microsoft', 'model', 'agent', 'gemini', 'claude', 'gpt', 'chip']
      .filter(keyword => text.includes(keyword)).length
  };

  if (scores.omg > scores.lol && scores.omg >= scores.fyi) return 'omg';
  if (scores.lol > scores.omg && scores.lol >= scores.fyi) return 'lol';
  return 'fyi';
}

function summarizeArticle(summary: string): string {
  const text = summary.replace(/\s+/g, ' ').trim();
  if (text.length <= 220) return text;
  return `${text.slice(0, 217).trim()}...`;
}

function selectEditionArticles(
  processedArticlesByCategory: Record<'omg' | 'lol' | 'fyi', ProcessedArticle[]>,
  edition: 'am' | 'pm'
) {
  const selected = {
    omg: [] as ProcessedArticle[],
    lol: [] as ProcessedArticle[],
    fyi: [] as ProcessedArticle[]
  };

  if (edition === 'am') {
    selected.fyi = processedArticlesByCategory.fyi.slice(0, 6);
    selected.omg = processedArticlesByCategory.omg.slice(0, 3);
    selected.lol = processedArticlesByCategory.lol.slice(0, 1);
  } else {
    selected.omg = processedArticlesByCategory.omg.slice(0, 5);
    selected.lol = processedArticlesByCategory.lol.slice(0, 4);
    selected.fyi = processedArticlesByCategory.fyi.slice(0, 1);
  }

  return selected;
}

function cacheEditionContent(editionContent: EditionContent): EditionContent {
  processedContentCache[editionContent.edition] = editionContent;
  return editionContent;
}

export function createEditionContentFromRSS(articles: RSSArticle[], edition: 'am' | 'pm'): EditionContent {
  const processedArticlesByCategory: Record<'omg' | 'lol' | 'fyi', ProcessedArticle[]> = {
    omg: [],
    lol: [],
    fyi: []
  };

  for (const article of articles) {
    const category = categorizeArticleLocally(article);
    const articleDate = typeof article.pubDate === 'string' ? new Date(article.pubDate) : article.pubDate;

    processedArticlesByCategory[category].push({
      id: generateArticleId(article),
      originalTitle: article.title,
      originalSummary: article.summary,
      rewrittenTitle: article.title,
      rewrittenSummary: summarizeArticle(article.summary),
      category,
      qualityScore: 5,
      freshness: getFreshnessLabel(articleDate, new Date()),
      source: article.source,
      link: article.link,
      image: article.image,
      pubDate: articleDate,
      processedAt: new Date(),
      edition
    });
  }

  for (const category of categories) {
    processedArticlesByCategory[category].sort((a, b) => {
      const aDate = typeof a.pubDate === 'string' ? new Date(a.pubDate) : a.pubDate;
      const bDate = typeof b.pubDate === 'string' ? new Date(b.pubDate) : b.pubDate;
      return bDate.getTime() - aDate.getTime();
    });
  }

  const selected = selectEditionArticles(processedArticlesByCategory, edition);

  return cacheEditionContent({
    edition,
    articles: selected,
    processedAt: new Date(),
    totalArticles: selected.omg.length + selected.lol.length + selected.fyi.length
  });
}

// AI categorization function
async function categorizeArticle(article: RSSArticle): Promise<'omg' | 'lol' | 'fyi'> {
  try {
    const prompt = `Analyze this article and categorize it as OMG, LOL, or FYI based on its content:

Title: ${article.title}
Summary: ${article.summary}
Source: ${article.source}

Categories:
- OMG: shocking, surprising, hard to believe AI news
- LOL: funny, weird, entertaining AI stories  
- FYI: serious, important, educational AI updates

Respond with only one word: OMG, LOL, or FYI`;

    const completion = await generateText('ai-agent', {
      prompt,
      temperature: 0.3,
      maxTokens: 10,
    });

    const category = completion.text.trim().toLowerCase();
    
    if (category === 'omg' || category === 'lol' || category === 'fyi') {
      return category as 'omg' | 'lol' | 'fyi';
    }
    
    // Default to FYI if unsure
    return 'fyi';
  } catch (error) {
    console.error('Error categorizing article:', error);
    return 'fyi';
  }
}

// AI voice rewriting function
async function rewriteArticleContent(article: RSSArticle, category: 'omg' | 'lol' | 'fyi'): Promise<{ title: string; summary: string }> {
  try {
    const voiceInstructions = {
      omg: "Rewrite this in a dramatic, urgent voice - make it sound unbelievable and shocking",
      lol: "Rewrite this in a funny, casual voice - like a friend texting you",
      fyi: "Rewrite this in a sharp, clear voice - straight to the point"
    };

    const prompt = `${voiceInstructions[category]}.

Title: ${article.title}
Summary: ${article.summary}

Provide:
NEW TITLE: [Your rewritten title]
NEW SUMMARY: [Your rewritten summary]`;

    const completion = await generateText('ai-agent', {
      prompt,
      temperature: category === 'lol' ? 0.8 : 0.6,
      maxTokens: 200,
    });

    const response = completion.text || '';
    
    // Parse the response
    const titleMatch = response.match(/NEW TITLE:\s*(.+)/);
    const summaryMatch = response.match(/NEW SUMMARY:\s*(.+)/);
    
    const title = titleMatch?.[1] || article.title;
    const summary = summaryMatch?.[1] || article.summary;
    
    return { title, summary };
  } catch (error) {
    console.error('Error rewriting article:', error);
    return { title: article.title, summary: article.summary };
  }
}

// AI quality scoring function
async function scoreArticleQuality(article: RSSArticle, category: 'omg' | 'lol' | 'fyi', rewrittenContent: { title: string; summary: string }): Promise<number> {
  try {
    const criteria = {
      omg: "Rate how shocking and surprising this AI news is (1-10). Is it truly unbelievable?",
      lol: "Rate how funny and entertaining this AI story is (1-10). Would people actually laugh?",
      fyi: "Rate how important and educational this AI update is (1-10). Does it matter to professionals?"
    };

    const prompt = `${criteria[category]}. Rate fairly - give 3+ if it's reasonably good.

Title: ${rewrittenContent.title}
Summary: ${rewrittenContent.summary}

Respond with only a number from 1-10:`;

    const completion = await generateText('ai-agent', {
      prompt,
      temperature: 0.2,
      maxTokens: 5,
    });

    const score = parseInt(completion.text.trim() || '5');
    return Math.min(10, Math.max(1, score));
  } catch (error) {
    console.error('Error scoring article:', error);
    return 5;
  }
}

// Main processing function
export async function processRSSArticles(edition: 'am' | 'pm'): Promise<EditionContent> {
  console.log(`Starting AI agent processing for ${edition.toUpperCase()} edition...`);
  
  // Get RSS articles
  const response = await fetch(`${appBaseUrl()}/api/rss-feeds`);
  const data = await response.json();
  const articles: RSSArticle[] = data.articles || [];
  
  console.log(`Fetched ${articles.length} RSS articles for processing`);

  if (!hasRemoteLlm('ai-agent')) {
    console.warn('No remote AI agent provider configured, using local RSS edition content.');
    return createEditionContentFromRSS(articles, edition);
  }
  
  // Process each article
  const processedArticlesByCategory: Record<'omg' | 'lol' | 'fyi', ProcessedArticle[]> = {
    omg: [],
    lol: [],
    fyi: []
  };
  
  for (const article of articles) {
    const articleId = generateArticleId(article);
    
    // Categorize using AI
    const category = await categorizeArticle(article);
    
    // Rewrite content in appropriate voice
    const rewrittenContent = await rewriteArticleContent(article, category);
    
    // Score quality
    const qualityScore = await scoreArticleQuality(article, category, rewrittenContent);
    
    // Only include articles scoring 3 or above
    if (qualityScore < 3) {
      continue;
    }
    
    const processedArticle: ProcessedArticle = {
      id: articleId,
      originalTitle: article.title,
      originalSummary: article.summary,
      rewrittenTitle: rewrittenContent.title,
      rewrittenSummary: rewrittenContent.summary,
      category,
      qualityScore,
      freshness: getFreshnessLabel(article.pubDate, new Date()),
      source: article.source,
      link: article.link,
      image: article.image,
      pubDate: article.pubDate,
      processedAt: new Date(),
      edition
    };
    
    processedArticlesByCategory[category].push(processedArticle);
  }
  
  // Sort by publication date (newest first)
  categories.forEach(category => {
    processedArticlesByCategory[category].sort((a, b) => {
      const aDate = typeof a.pubDate === 'string' ? new Date(a.pubDate) : a.pubDate;
      const bDate = typeof b.pubDate === 'string' ? new Date(b.pubDate) : b.pubDate;
      return bDate.getTime() - aDate.getTime();
    });
  });
  
  const selected = selectEditionArticles(processedArticlesByCategory, edition);
  
  const editionContent = {
    edition,
    articles: selected,
    processedAt: new Date(),
    totalArticles: selected.omg.length + selected.lol.length + selected.fyi.length
  };

  return cacheEditionContent(editionContent);
}

// Get processed content for a specific edition
export function getProcessedContent(edition: 'am' | 'pm'): EditionContent | null {
  return processedContentCache[edition] ?? null;
}
