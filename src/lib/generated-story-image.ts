import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { BriefingCategory } from "./edition";

interface GeneratedImageResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
        inline_data?: {
          mime_type?: string;
          data?: string;
        };
      }>;
    };
  }>;
}

const imageCacheDir = path.join(process.cwd(), ".cache", "omglolfyi", "story-images");

function candidateModels(): string[] {
  return Array.from(
    new Set([
      process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image-preview",
      "gemini-2.5-flash-image",
    ])
  );
}

function imageCacheKey(input: { category: BriefingCategory; title: string; source: string }): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex").slice(0, 24);
}

function categoryInstruction(category: BriefingCategory): string {
  if (category === "omg") {
    return "Mood: high stakes, tension, trust, money, power, or risk.";
  }

  if (category === "lol") {
    return "Mood: absurd, witty, slightly chaotic, but still smart.";
  }

  return "Mood: useful context, clever workflow, practical signal.";
}

function imagePrompt(input: { category: BriefingCategory; title: string; source: string }): string {
  return `Create a 16:9 editorial image for an AI news timeline.

Story title: ${input.title}
Source: ${input.source}
Category: ${input.category.toUpperCase()}
${categoryInstruction(input.category)}

Style: sharp modern editorial illustration, cinematic lighting, high contrast, smart tabloid energy, visually specific to the story topic.
Composition: one clear central concept, readable at small card size, no UI mockup, no fake article card, no website screenshot.
Text: no words, no logos, no watermarks, no captions.
Avoid: generic robots, random glowing brains, stock-photo handshake, cluttered dashboards, duplicated headline text.`;
}

function extractImage(response: GeneratedImageResponse): { mimeType: string; data: Buffer } | null {
  const parts = response.candidates?.[0]?.content?.parts ?? [];

  for (const part of parts) {
    const inlineData = part.inlineData
      ? { data: part.inlineData.data, mimeType: part.inlineData.mimeType }
      : { data: part.inline_data?.data, mimeType: part.inline_data?.mime_type };
    const mimeType = inlineData.mimeType ?? "image/png";

    if (inlineData.data) {
      return {
        mimeType,
        data: Buffer.from(inlineData.data, "base64"),
      };
    }
  }

  return null;
}

export async function getGeneratedStoryImage(input: {
  category: BriefingCategory;
  title: string;
  source: string;
}): Promise<{ data: Buffer; mimeType: string } | null> {
  if (!process.env.GEMINI_API_KEY) {
    return null;
  }

  const cacheKey = imageCacheKey(input);
  const cachePath = path.join(imageCacheDir, `${cacheKey}.png`);

  try {
    return {
      data: await readFile(cachePath),
      mimeType: "image/png",
    };
  } catch {
    // Cache miss, generate below.
  }

  const errors: string[] = [];
  let generated: { mimeType: string; data: Buffer } | null = null;

  for (const model of candidateModels()) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: imagePrompt(input) }],
            },
          ],
        }),
        signal: AbortSignal.timeout(20000),
      }
    );

    if (!response.ok) {
      errors.push(`${model}: ${response.status} ${await response.text()}`);
      continue;
    }

    generated = extractImage((await response.json()) as GeneratedImageResponse);
    if (generated) break;
  }

  if (!generated) {
    throw new Error(`Gemini image generation failed for all candidate models. ${errors.join(" | ")}`);
  }

  await mkdir(imageCacheDir, { recursive: true });
  await writeFile(cachePath, generated.data);

  return generated;
}
