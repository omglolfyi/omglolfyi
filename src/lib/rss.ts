import Parser from "rss-parser";

export interface RSSArticle {
  title: string;
  summary: string;
  image: string | null;
  link: string;
  pubDate: Date;
  source: string;
}

export interface RSSFeed {
  url: string;
  name: string;
}

type ParserItemWithMedia = Parser.Item & {
  isoDate?: string;
  updated?: string;
  "dc:date"?: string;
  "media:content"?: { url?: string };
  "media:thumbnail"?: { url?: string };
};

const parser = new Parser();
const itemsPerFeed = 25;

const RSS_FEEDS: RSSFeed[] = [
  {
    url: "https://openai.com/news/rss.xml",
    name: "OpenAI"
  },
  {
    url: "https://planet-ai.net/rss.xml",
    name: "Planet AI"
  },
  {
    url: "https://huggingface.co/blog/feed.xml",
    name: "Hugging Face"
  },
  {
    url: "https://techcrunch.com/feed",
    name: "TechCrunch"
  },
  {
    url: "https://www.theverge.com/rss/index.xml",
    name: "The Verge"
  },
  {
    url: "https://feeds.arstechnica.com/arstechnica/index",
    name: "Ars Technica"
  },
  {
    url: "https://venturebeat.com/feed",
    name: "VentureBeat"
  },
  {
    url: "https://www.wired.com/feed/rss",
    name: "Wired"
  },
  {
    url: "https://feeds.feedburner.com/nvidiablog",
    name: "NVIDIA Blog"
  },
  {
    url: "https://developer.nvidia.com/blog/feed/",
    name: "NVIDIA Developer"
  }
];

function extractImage(item: ParserItemWithMedia): string | null {
  if (item.enclosure && item.enclosure.type?.startsWith("image/")) {
    return item.enclosure.url ?? null;
  }

  const mediaContent = item["media:content"];
  if (mediaContent?.url) {
    return mediaContent.url;
  }

  const mediaThumbnail = item["media:thumbnail"];
  if (mediaThumbnail?.url) {
    return mediaThumbnail.url;
  }

  if (item.content) {
    const imgMatch = item.content.match(/<img[^>]+src="([^"]+)"/);
    if (imgMatch) {
      return imgMatch[1];
    }
  }

  return null;
}

function parseItemDate(item: ParserItemWithMedia): Date {
  const dateCandidates = [item.isoDate, item.pubDate, item["dc:date"], item.updated];

  for (const candidate of dateCandidates) {
    if (!candidate) continue;

    const parsedDate = new Date(candidate);
    if (!Number.isNaN(parsedDate.getTime())) {
      return parsedDate;
    }
  }

  return new Date(0);
}

function itemToArticle(item: ParserItemWithMedia, source: string): RSSArticle {
  return {
    title: item.title || "",
    summary: item.contentSnippet || item.summary || item.content || "",
    image: extractImage(item),
    link: item.link || "",
    pubDate: parseItemDate(item),
    source,
  };
}

export async function fetchRSSFeeds(): Promise<RSSArticle[]> {
  const allArticles: RSSArticle[] = [];
  
  for (const feed of RSS_FEEDS) {
    try {
      console.log(`Fetching RSS feed from ${feed.name}...`);
      const feedData = await parser.parseURL(feed.url);
      
      const articles = feedData.items
        .filter(item => item.title && item.link) // Only include items with title and link
        .slice(0, itemsPerFeed) // Get a deeper scan per feed so the timeline has real depth
        .map(item => {
          return itemToArticle(item, feed.name);
        });
      
      allArticles.push(...articles);
      console.log(`Fetched ${articles.length} articles from ${feed.name}`);
      
    } catch (error) {
      console.error(`Error fetching RSS feed from ${feed.name}:`, error);
    }
  }
  
  // Sort all articles by publication date (newest first)
  allArticles.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
  
  console.log(`Total articles fetched: ${allArticles.length}`);
  return allArticles;
}

export async function fetchSingleRSSFeed(feedUrl: string, feedName: string): Promise<RSSArticle[]> {
  try {
    console.log(`Fetching RSS feed from ${feedName}...`);
    const feedData = await parser.parseURL(feedUrl);
    
    const articles = feedData.items
      .filter(item => item.title && item.link)
      .slice(0, itemsPerFeed)
      .map(item => {
        return itemToArticle(item, feedName);
      });
    
    console.log(`Fetched ${articles.length} articles from ${feedName}`);
    return articles;
    
  } catch (error) {
    console.error(`Error fetching RSS feed from ${feedName}:`, error);
    return [];
  }
}

// In-memory storage for articles (in production, this would be a database)
let cachedArticles: RSSArticle[] = [];
let lastFetchTime: Date | null = null;

export async function getCachedArticles(options: { refresh?: boolean } = {}): Promise<RSSArticle[]> {
  const now = new Date();
  
  // Cache for 30 minutes
  if (!options.refresh && lastFetchTime && (now.getTime() - lastFetchTime.getTime()) < 30 * 60 * 1000) {
    console.log('Returning cached RSS articles');
    return cachedArticles;
  }
  
  console.log('Fetching fresh RSS articles...');
  cachedArticles = await fetchRSSFeeds();
  lastFetchTime = now;
  
  return cachedArticles;
}

export function getArticlesBySource(source: string): RSSArticle[] {
  return cachedArticles.filter(article => article.source === source);
}

export function getLatestArticles(limit: number = 50): RSSArticle[] {
  return cachedArticles.slice(0, limit);
}
