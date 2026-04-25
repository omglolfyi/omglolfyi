export interface NewsItem {
  title: string;
  description: string;
  category: "omg" | "lol" | "fyi";
}

export async function generateAINews(category: "omg" | "lol" | "fyi", edition: "am" | "pm" = "pm"): Promise<{ headline: string; summary: string; score: number }[]> {
  try {
    const response = await fetch('/api/generate-news', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ category, edition }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data.items || [];
  } catch (error) {
    console.error(`Error generating ${category} content:`, error);
    // Fallback content with Story interface
    const fallbacks = {
      omg: [
        { headline: "AI breakthrough announced by leading research lab", summary: "Scientists have made a groundbreaking discovery in artificial intelligence that could change everything.", score: 0 },
        { headline: "New AI capabilities stun scientific community", summary: "Researchers unveiled AI systems with abilities previously thought impossible.", score: 0 },
        { headline: "Major tech company reveals revolutionary AI system", summary: "A leading technology company announced an AI breakthrough that surpasses all previous achievements.", score: 0 },
        { headline: "AI achieves unprecedented milestone in development", summary: "Artificial intelligence has reached a new milestone that experts thought was years away.", score: 0 }
      ],
      lol: [
        { headline: "AI assistant develops personality, starts telling jokes", summary: "A customer service AI suddenly began cracking jokes, leaving both customers and developers confused.", score: 0 },
        { headline: "Robot fails at simple task in hilarious way", summary: "An expensive robot designed for complex tasks struggled hilariously with something a child could do easily.", score: 0 },
        { headline: "AI model trained on memes becomes internet sensation", summary: "An AI trained exclusively on internet memes now communicates only in meme format, to everyone's amusement.", score: 0 },
        { headline: "Chatbot goes viral for witty comebacks", summary: "A banking chatbot developed unexpected sass and became famous for its clever responses to customer queries.", score: 0 }
      ],
      fyi: [
        { headline: "AI industry reports record growth this quarter", summary: "The artificial intelligence sector has experienced unprecedented growth, with investments reaching all-time highs.", score: 0 },
        { headline: "New regulations proposed for AI development", summary: "Government agencies have introduced comprehensive guidelines for responsible AI development and deployment.", score: 0 },
        { headline: "Research funding for AI reaches new heights", summary: "Academic institutions and private companies have increased funding for AI research by record amounts.", score: 0 },
        { headline: "Industry leaders announce AI safety initiatives", summary: "Major technology companies have collaborated on new safety standards for artificial intelligence systems.", score: 0 }
      ]
    };
    return fallbacks[category];
  }
}
