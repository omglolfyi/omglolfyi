import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { BriefingItem } from "./edition";

export interface CachedStoryBrief {
  title: string;
  brief: string[];
  whyItMatters: string;
  createdAt: string;
}

interface StoryBriefCacheFile {
  version: number;
  stories: Record<string, CachedStoryBrief>;
}

const cacheDir = path.join(process.cwd(), ".cache", "omglolfyi");
const cacheFile = path.join(cacheDir, "story-briefs.json");
const cacheVersion = 2;

let cachePromise: Promise<StoryBriefCacheFile> | null = null;
let writeQueue = Promise.resolve();

function defaultCache(): StoryBriefCacheFile {
  return {
    version: cacheVersion,
    stories: {},
  };
}

function storyInputHash(item: BriefingItem): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        id: item.id,
        link: item.link,
        category: item.category,
        title: item.title,
        summary: item.summary,
        canonicalUrl: item.canonicalUrl,
        extractionStatus: item.extractionStatus,
      })
    )
    .digest("hex")
    .slice(0, 16);
}

export function storyBriefCacheKey(item: BriefingItem): string {
  return `${item.id}:${storyInputHash(item)}`;
}

async function readCache(): Promise<StoryBriefCacheFile> {
  if (cachePromise) {
    return cachePromise;
  }

  cachePromise = readFile(cacheFile, "utf8")
    .then((content) => {
      const parsed = JSON.parse(content) as StoryBriefCacheFile;
      return parsed.version === cacheVersion && parsed.stories ? parsed : defaultCache();
    })
    .catch(() => defaultCache());

  return cachePromise;
}

async function persistCache(cache: StoryBriefCacheFile): Promise<void> {
  await mkdir(cacheDir, { recursive: true });
  await writeFile(cacheFile, JSON.stringify(cache, null, 2));
}

export async function getCachedStoryBrief(item: BriefingItem): Promise<CachedStoryBrief | null> {
  const cache = await readCache();
  return cache.stories[storyBriefCacheKey(item)] ?? null;
}

export async function setCachedStoryBrief(item: BriefingItem, brief: Omit<CachedStoryBrief, "createdAt">): Promise<void> {
  const key = storyBriefCacheKey(item);
  const cache = await readCache();

  cache.stories[key] = {
    ...brief,
    createdAt: new Date().toISOString(),
  };

  const keys = Object.keys(cache.stories);
  if (keys.length > 250) {
    const keysByAge = keys.sort((a, b) => {
      return new Date(cache.stories[a].createdAt).getTime() - new Date(cache.stories[b].createdAt).getTime();
    });

    for (const staleKey of keysByAge.slice(0, keys.length - 250)) {
      delete cache.stories[staleKey];
    }
  }

  writeQueue = writeQueue.then(() => persistCache(cache));
  await writeQueue;
}
