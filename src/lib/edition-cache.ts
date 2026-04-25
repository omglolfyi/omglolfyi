import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { DailyEdition, EditionType } from "./edition";

interface CachedEditionFile {
  version: number;
  edition: DailyEdition;
  cachedAt: string;
  expiresAt: string;
}

const cacheDir = path.join(process.cwd(), ".cache", "omglolfyi", "editions");
const cacheVersion = 18;

function editionCachePath(type: EditionType, date: string, mode: "agent" | "local"): string {
  return path.join(cacheDir, `${date}-${type}-${mode}.json`);
}

function isFresh(cachedEdition: CachedEditionFile): boolean {
  return cachedEdition.version === cacheVersion && new Date(cachedEdition.expiresAt).getTime() > Date.now();
}

export async function getCachedEdition(
  type: EditionType,
  date: string,
  mode: "agent" | "local"
): Promise<DailyEdition | null> {
  try {
    const content = await readFile(editionCachePath(type, date, mode), "utf8");
    const cachedEdition = JSON.parse(content) as CachedEditionFile;

    if (!isFresh(cachedEdition)) {
      return null;
    }

    return cachedEdition.edition;
  } catch {
    return null;
  }
}

export async function setCachedEdition(edition: DailyEdition, mode: "agent" | "local"): Promise<void> {
  await mkdir(cacheDir, { recursive: true });

  const payload: CachedEditionFile = {
    version: cacheVersion,
    edition,
    cachedAt: new Date().toISOString(),
    expiresAt: edition.nextDropAt,
  };

  await writeFile(editionCachePath(edition.type, edition.id.slice(-10), mode), JSON.stringify(payload, null, 2));
}
