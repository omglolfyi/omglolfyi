import { fetchRSSFeeds } from './rss';

// Test function to verify RSS feed ingestion
export async function testRSSFeeds() {
  console.log('Testing RSS feed ingestion...');
  
  try {
    const articles = await fetchRSSFeeds();
    
    console.log(`Successfully fetched ${articles.length} articles`);
    
    // Display first few articles from each source
    const sources = ['TechCrunch', 'The Verge', 'Ars Technica', 'VentureBeat', 'Wired'];
    
    sources.forEach(source => {
      const sourceArticles = articles.filter(article => article.source === source);
      console.log(`\n${source}: ${sourceArticles.length} articles`);
      
      if (sourceArticles.length > 0) {
        const firstArticle = sourceArticles[0];
        console.log(`  Latest: ${firstArticle.title}`);
        console.log(`  Image: ${firstArticle.image || 'No image'}`);
        console.log(`  Date: ${firstArticle.pubDate.toISOString()}`);
      }
    });
    
    return articles;
    
  } catch (error) {
    console.error('Error testing RSS feeds:', error);
    throw error;
  }
}
