"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sourceAccess, type AccessStatus } from "@/lib/source-access";

type EditionType = "am" | "pm";
type BriefingCategory = "omg" | "lol" | "fyi";
type StoryFilter = BriefingCategory | "all";

interface BriefingItem {
  id: string;
  title: string;
  summary: string;
  brief: string[];
  whyItMatters: string;
  source: string;
  link: string;
  canonicalUrl?: string;
  accessStatus?: AccessStatus;
  extractionStatus?: "full" | "snippet" | "blocked" | "failed";
  image: string | null;
  category: BriefingCategory;
  hypeScore: 1 | 2 | 3 | 4 | 5;
  publishedAt: string;
  relatedLinks: {
    title: string;
    source: string;
    link: string;
    accessStatus?: AccessStatus;
  }[];
  agentGenerated?: boolean;
}

interface DailyEdition {
  id: string;
  type: EditionType;
  label: string;
  generatedAt: string;
  nextDropAt: string;
  take: {
    headline: string;
    body: string;
    filedAt: string;
    signalCount: number;
    sourceCount: number;
    sources: string[];
  };
  lead: BriefingItem | null;
  topStories: BriefingItem[];
  omg: BriefingItem | null;
  lol: BriefingItem | null;
  fyi: BriefingItem | null;
  sources: string[];
}

interface ScanStats {
  cacheStatus: string;
  rawArticleCount: number | null;
  scannedAt: string;
  sourceCount: number;
  topStoryCount: number;
}

interface TasteProfile {
  savedStoryIds: string[];
  hiddenStoryIds: string[];
  likedStoryIds: string[];
  dislikedStoryIds: string[];
  categoryWeights: Record<BriefingCategory, number>;
  sourceWeights: Record<string, number>;
  topicWeights: Record<string, number>;
  lastVisitedAt: string | null;
}

type TasteSignal = "more" | "less";

const tasteStorageKey = "omglolfyi:taste:v1";

const topicSignals: { topic: string; terms: string[] }[] = [
  { topic: "agents", terms: ["agent", "agentic", "workflow", "automation"] },
  { topic: "openai", terms: ["openai", "chatgpt", "sora", "sam altman", "gpt"] },
  { topic: "anthropic", terms: ["anthropic", "claude"] },
  { topic: "google", terms: ["google", "gemini", "deepmind"] },
  { topic: "security", terms: ["security", "breach", "risk", "threat", "unauthorized", "attack"] },
  { topic: "money", terms: ["funding", "valuation", "ipo", "billion", "revenue", "startup"] },
  { topic: "research", terms: ["research", "benchmark", "model", "llm", "inference", "training"] },
  { topic: "hardware", terms: ["chip", "gpu", "nvidia", "compute", "data center", "datacenter"] },
  { topic: "consumer", terms: ["app", "chrome", "tinder", "orb", "identity", "dating", "users"] },
  { topic: "policy", terms: ["trump", "government", "regulation", "policy", "copyright", "lawsuit"] },
  { topic: "tools", terms: ["design", "code", "coding", "developer", "prompt", "skills"] },
  { topic: "weird-ai", terms: ["weird", "absurd", "lol", "orb", "poetry", "dating", "human"] },
];

const categoryMarks: Record<
  BriefingCategory,
  { label: string; className: string; accent: string; line: string; point: string }
> = {
  omg: {
    label: "OMG",
    className: "border-[#ff2b2b] bg-[#ff2b2b] text-white",
    accent: "bg-[#ff2b2b]",
    line: "Stakes, power, trust.",
    point: "When the AI story has consequences.",
  },
  lol: {
    label: "LOL",
    className: "border-[#b7ff00] bg-[#b7ff00] text-zinc-950",
    accent: "bg-[#b7ff00]",
    line: "Absurd, but useful.",
    point: "When the weird part tells the truth.",
  },
  fyi: {
    label: "FYI",
    className: "border-[#00a7b5] bg-[#00a7b5] text-white",
    accent: "bg-[#00a7b5]",
    line: "Useful context.",
    point: "When the change is worth remembering.",
  },
};

function createDefaultTasteProfile(): TasteProfile {
  return {
    savedStoryIds: [],
    hiddenStoryIds: [],
    likedStoryIds: [],
    dislikedStoryIds: [],
    categoryWeights: { omg: 0, lol: 0, fyi: 0 },
    sourceWeights: {},
    topicWeights: {},
    lastVisitedAt: null,
  };
}

function uniqueValues(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

function toggleValue(values: string[], value: string): string[] {
  return values.includes(value) ? values.filter((item) => item !== value) : uniqueValues([value, ...values]);
}

function clampWeight(value: number): number {
  return Math.max(-8, Math.min(8, value));
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? uniqueValues(value.filter((item): item is string => typeof item === "string")) : [];
}

function normalizeWeightRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter((entry): entry is [string, number] => typeof entry[0] === "string" && typeof entry[1] === "number")
      .map(([key, weight]) => [key, clampWeight(weight)])
  );
}

function normalizeCategoryWeights(value: unknown): Record<BriefingCategory, number> {
  const weights = normalizeWeightRecord(value);

  return {
    omg: weights.omg ?? 0,
    lol: weights.lol ?? 0,
    fyi: weights.fyi ?? 0,
  };
}

function parseTasteProfile(rawProfile: string | null): TasteProfile {
  if (!rawProfile) {
    return createDefaultTasteProfile();
  }

  try {
    const parsedProfile = JSON.parse(rawProfile) as Partial<TasteProfile>;

    return {
      savedStoryIds: normalizeStringArray(parsedProfile.savedStoryIds),
      hiddenStoryIds: normalizeStringArray(parsedProfile.hiddenStoryIds),
      likedStoryIds: normalizeStringArray(parsedProfile.likedStoryIds),
      dislikedStoryIds: normalizeStringArray(parsedProfile.dislikedStoryIds),
      categoryWeights: normalizeCategoryWeights(parsedProfile.categoryWeights),
      sourceWeights: normalizeWeightRecord(parsedProfile.sourceWeights),
      topicWeights: normalizeWeightRecord(parsedProfile.topicWeights),
      lastVisitedAt: typeof parsedProfile.lastVisitedAt === "string" ? parsedProfile.lastVisitedAt : null,
    };
  } catch {
    return createDefaultTasteProfile();
  }
}

function storySearchText(item: BriefingItem): string {
  return `${item.title} ${item.summary} ${item.brief?.join(" ") ?? ""} ${item.whyItMatters}`.toLowerCase();
}

function storyTopics(item: BriefingItem): string[] {
  const text = storySearchText(item);

  return topicSignals
    .filter((signal) => signal.terms.some((term) => text.includes(term)))
    .map((signal) => signal.topic);
}

function storyTasteScore(item: BriefingItem, profile: TasteProfile): number {
  const topicScore = storyTopics(item).reduce((score, topic) => score + (profile.topicWeights[topic] ?? 0), 0);
  const savedBoost = profile.savedStoryIds.includes(item.id) ? 2 : 0;
  const likedBoost = profile.likedStoryIds.includes(item.id) ? 3 : 0;
  const dislikedDrag = profile.dislikedStoryIds.includes(item.id) ? -3 : 0;

  return (
    (profile.categoryWeights[item.category] ?? 0) * 1.5 +
    (profile.sourceWeights[item.source] ?? 0) +
    topicScore * 0.8 +
    savedBoost +
    likedBoost +
    dislikedDrag
  );
}

function tuneStory(profile: TasteProfile, item: BriefingItem, signal: TasteSignal): TasteProfile {
  const direction = signal === "more" ? 1 : -1;
  const topics = storyTopics(item);
  const likedStoryIds =
    signal === "more"
      ? uniqueValues([item.id, ...profile.likedStoryIds])
      : profile.likedStoryIds.filter((storyId) => storyId !== item.id);
  const dislikedStoryIds =
    signal === "less"
      ? uniqueValues([item.id, ...profile.dislikedStoryIds])
      : profile.dislikedStoryIds.filter((storyId) => storyId !== item.id);

  return {
    ...profile,
    likedStoryIds,
    dislikedStoryIds,
    categoryWeights: {
      ...profile.categoryWeights,
      [item.category]: clampWeight((profile.categoryWeights[item.category] ?? 0) + direction),
    },
    sourceWeights: {
      ...profile.sourceWeights,
      [item.source]: clampWeight((profile.sourceWeights[item.source] ?? 0) + direction),
    },
    topicWeights: topics.reduce(
      (weights, topic) => ({
        ...weights,
        [topic]: clampWeight((weights[topic] ?? 0) + direction),
      }),
      { ...profile.topicWeights }
    ),
  };
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedMinutes = String(minutes).padStart(2, "0");
  const paddedSeconds = String(seconds).padStart(2, "0");

  return `${hours}:${paddedMinutes}:${paddedSeconds}`;
}

function formatRelativeTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= 0) {
    return "undated";
  }

  const diffMs = Date.now() - date.getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));

  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 minute ago";
  if (minutes < 60) return `${minutes} minutes ago`;

  const hours = Math.floor(minutes / 60);
  if (hours === 1) return "1 hour ago";
  return `${hours} hours ago`;
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function formatPublishedDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= 0) {
    return "undated";
  }

  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);

  if (isSameCalendarDay(date, now)) {
    return `Today, ${time}`;
  }

  if (isSameCalendarDay(date, yesterday)) {
    return `Yesterday, ${time}`;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(date);
}

function formatSourceRollcall(sources: string[]): string {
  if (sources.length === 0) {
    return "the current stack";
  }

  if (sources.length === 1) {
    return sources[0];
  }

  if (sources.length === 2) {
    return `${sources[0]} and ${sources[1]}`;
  }

  if (sources.length === 3) {
    return `${sources[0]}, ${sources[1]}, and ${sources[2]}`;
  }

  return `${sources[0]}, ${sources[1]}, ${sources[2]}, and ${sources.length - 3} more`;
}

function scanCompleteMessage(edition: DailyEdition, scan?: ScanStats): string {
  if (scan?.rawArticleCount) {
    return `Scan complete: refreshed ${scan.rawArticleCount} source items into ${scan.topStoryCount} ranked signals.`;
  }

  return `Scan complete: refreshed ${edition.topStories.length} ranked signals from ${edition.sources.length} sources.`;
}

function CategoryMark({ category }: { category: BriefingCategory }) {
  const mark = categoryMarks[category];

  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2.5 py-1 text-xs font-black ${mark.className}`}
    >
      <span>{mark.label}</span>
    </span>
  );
}

function StoryArt({ item, isLead = false }: { item: BriefingItem; isLead?: boolean }) {
  const imageSrc = item.image;

  if (!imageSrc) {
    return null;
  }

  return (
    <div className="relative self-start overflow-hidden rounded-sm border-2 border-zinc-950 bg-white">
      {/* RSS images come from arbitrary publisher/CDN hosts, so use a normal image instead of Next's host allowlist. */}
      <img
        src={imageSrc}
        alt={item.title}
        loading={isLead ? "eager" : "lazy"}
        decoding="async"
        className={`${isLead ? "aspect-[4/3]" : "aspect-[5/4]"} block w-full object-cover saturate-125 contrast-110`}
      />
    </div>
  );
}

function SourceStack({ item, relatedLinks }: { item: BriefingItem; relatedLinks: BriefingItem["relatedLinks"] }) {
  const rawSourceLinks: {
    accessStatus?: AccessStatus;
    extractionStatus?: BriefingItem["extractionStatus"];
    link: string;
    source: string;
    title: string;
  }[] = [
    {
      title: item.title,
      source: item.source,
      link: item.link,
      accessStatus: item.accessStatus,
      extractionStatus: item.extractionStatus,
    },
    ...relatedLinks,
  ];
  const sourceLinks = rawSourceLinks
    .map((sourceLink) => ({
      ...sourceLink,
      access: sourceAccess(sourceLink.source, sourceLink.link),
    }))
    .sort((a, b) => a.access.rank - b.access.rank || a.source.localeCompare(b.source));
  const dedupedSourceLinks = sourceLinks.filter(
    (sourceLink, index) =>
      sourceLinks.findIndex((candidate) => candidate.link === sourceLink.link || candidate.source === sourceLink.source) === index
  );
  const sourceCount = dedupedSourceLinks.length;
  const hasNonOpenSource = dedupedSourceLinks.some((sourceLink) => sourceLink.access.status !== "open");

  return (
    <div className="border border-zinc-200 bg-zinc-50 px-3 py-2 text-zinc-700">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-black uppercase tracking-normal text-zinc-500">
          Source stack
          {hasNonOpenSource && <span className="ml-2 font-bold normal-case text-zinc-400">open links first</span>}
        </p>
        <p className="text-xs font-bold uppercase tracking-normal text-zinc-400">
          {sourceCount} {sourceCount === 1 ? "source" : "sources"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {dedupedSourceLinks.map((sourceLink, index) => (
          <a
            key={sourceLink.link}
            href={sourceLink.link}
            target="_blank"
            rel="noreferrer"
            title={sourceLink.title}
            className={`rounded-sm border px-2 py-1 text-xs font-bold transition hover:border-zinc-950 hover:text-zinc-950 ${
              index === 0
                ? "border-zinc-950 bg-white text-zinc-950"
                : "border-zinc-300 bg-white text-zinc-700"
            }`}
          >
            {sourceLink.source}
            {sourceLink.access.status !== "open" && (
              <span className="ml-2 border-l border-zinc-300 pl-2 text-[10px] font-black uppercase text-zinc-400">
                {sourceLink.access.label}
              </span>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}

function StoryControls({
  isDisliked,
  isLiked,
  isSaved,
  onHide,
  onSave,
  onSignal,
}: {
  isDisliked: boolean;
  isLiked: boolean;
  isSaved: boolean;
  onHide: () => void;
  onSave: () => void;
  onSignal: (signal: TasteSignal) => void;
}) {
  const baseButtonClass =
    "rounded-sm border border-zinc-300 px-2 py-1 text-xs font-bold text-zinc-600 transition hover:border-zinc-950 hover:text-zinc-950";

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Tune this feed">
      <button
        type="button"
        onClick={onSave}
        aria-pressed={isSaved}
        className={`${baseButtonClass} ${isSaved ? "border-zinc-950 bg-zinc-950 text-white hover:text-white" : "bg-white"}`}
      >
        {isSaved ? "Saved" : "Save"}
      </button>
      <button
        type="button"
        onClick={() => onSignal("more")}
        aria-pressed={isLiked}
        className={`${baseButtonClass} ${isLiked ? "border-[#b7ff00] bg-[#b7ff00] text-zinc-950" : "bg-white"}`}
      >
        More like this
      </button>
      <button
        type="button"
        onClick={() => onSignal("less")}
        aria-pressed={isDisliked}
        className={`${baseButtonClass} ${isDisliked ? "border-zinc-950 bg-zinc-200 text-zinc-950" : "bg-white"}`}
      >
        Less
      </button>
      <button type="button" onClick={onHide} className={`${baseButtonClass} bg-white`}>
        Hide
      </button>
    </div>
  );
}

function StoryItem({
  item,
  isDisliked = false,
  isLead = false,
  isLiked = false,
  isNew = false,
  isSaved = false,
  onHide,
  onSave,
  onSignal,
}: {
  item: BriefingItem;
  isDisliked?: boolean;
  isLead?: boolean;
  isLiked?: boolean;
  isNew?: boolean;
  isSaved?: boolean;
  onHide: () => void;
  onSave: () => void;
  onSignal: (signal: TasteSignal) => void;
}) {
  const relatedLinks = item.relatedLinks ?? [];
  const hasImage = Boolean(item.image);

  return (
    <article
      className={`relative border-b-2 border-zinc-950 py-6 ${
        isNew ? "bg-[#f4ffe6] pr-4" : ""
      }`}
    >
      <div className="mb-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {isNew && (
              <span className="inline-flex items-center rounded-sm border border-zinc-950 bg-zinc-950 px-2.5 py-1 text-xs font-black text-[#b7ff00]">
                NEW DROP
              </span>
            )}
            <CategoryMark category={item.category} />
            <span className="text-xs font-bold uppercase tracking-normal text-zinc-500">
              {formatPublishedDate(item.publishedAt)}
            </span>
          </div>
          <StoryControls
            isDisliked={isDisliked}
            isLiked={isLiked}
            isSaved={isSaved}
            onHide={onHide}
            onSave={onSave}
            onSignal={onSignal}
          />
        </div>
        <h2 className={`${isLead ? "text-4xl md:text-6xl" : "text-3xl md:text-4xl"} max-w-6xl font-black leading-none text-zinc-950`}>
          {item.title}
        </h2>
      </div>

      <div className={`grid items-start gap-5 ${hasImage ? "md:grid-cols-[300px_1fr]" : "md:grid-cols-1 md:pr-10"}`}>
        {hasImage && <StoryArt item={item} isLead={isLead} />}
        <div className={`${isLead ? "text-base" : "text-sm"} max-w-3xl space-y-3 leading-7 text-zinc-700`}>
          {(item.brief?.length ? item.brief : [item.summary]).map((paragraph, paragraphIndex) => (
            <p key={paragraphIndex}>{paragraph}</p>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <SourceStack item={item} relatedLinks={relatedLinks} />
      </div>
    </article>
  );
}

function LoadingBriefing() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-8">
      <div className="mb-5 h-8 w-44 animate-pulse rounded-md bg-zinc-200" />
      <div className="mb-4 h-12 max-w-3xl animate-pulse rounded-md bg-zinc-200" />
      <div className="h-48 max-w-5xl animate-pulse rounded-md bg-zinc-200" />
    </div>
  );
}

export default function Home() {
  const [edition, setEdition] = useState<DailyEdition | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [newStoryIds, setNewStoryIds] = useState<Set<string>>(() => new Set());
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [storyFilter, setStoryFilter] = useState<StoryFilter>("all");
  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(() => createDefaultTasteProfile());
  const [isTasteLoaded, setIsTasteLoaded] = useState(false);
  const [tasteMessage, setTasteMessage] = useState<string | null>(null);
  const latestEditionRef = useRef<DailyEdition | null>(null);

  const loadEdition = useCallback(async (options: { refresh?: boolean } = {}) => {
    setIsLoading(true);
    setError(null);
    if (options.refresh) {
      setScanMessage("Gathering fresh signals...");
    }

    try {
      const params = new URLSearchParams({ agent: "1" });

      if (options.refresh) {
        params.set("refresh", "1");
        params.set("scan", String(Date.now()));
      }

      const response = await fetch(`/api/edition?${params.toString()}`, { cache: "no-store" });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Failed to load the briefing.");
      }

      const nextEdition = data.edition as DailyEdition;
      const scanStats = data.scan as ScanStats | undefined;
      const previousEdition = latestEditionRef.current;

      if (options.refresh && previousEdition) {
        const previousIds = new Set(previousEdition.topStories.map((item) => item.id));
        const freshIds = nextEdition.topStories.filter((item) => !previousIds.has(item.id)).map((item) => item.id);
        const freshIdSet = new Set(freshIds);

        if (freshIds.length > 0) {
          nextEdition.topStories = [
            ...nextEdition.topStories.filter((item) => freshIdSet.has(item.id)),
            ...nextEdition.topStories.filter((item) => !freshIdSet.has(item.id)),
          ];
          nextEdition.lead = nextEdition.topStories[0] ?? nextEdition.lead;
          setNewStoryIds(freshIdSet);
          setStoryFilter("all");
          setScanMessage(
            `${freshIds.length} new ${freshIds.length === 1 ? "signal" : "signals"} jumped to the top.`
          );
        } else {
          setNewStoryIds(new Set());
          setScanMessage(scanCompleteMessage(nextEdition, scanStats));
        }
      } else if (!options.refresh) {
        setNewStoryIds(new Set());
        setScanMessage(null);
      }

      latestEditionRef.current = nextEdition;
      setEdition(nextEdition);
    } catch (err) {
      console.error("Error loading daily edition:", err);
      setError("The timeline did not load. Try refreshing in a moment.");
      if (options.refresh) {
        setScanMessage("Scan failed. Try again in a moment.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const resetTasteProfile = useCallback(() => {
    setTasteProfile({
      ...createDefaultTasteProfile(),
      lastVisitedAt: new Date().toISOString(),
    });
    setTasteMessage("Taste reset. Clean slate.");
  }, []);

  const toggleSavedStory = useCallback((item: BriefingItem) => {
    const isCurrentlySaved = tasteProfile.savedStoryIds.includes(item.id);
    setTasteProfile((currentProfile) => {
      const nextSavedStoryIds = toggleValue(currentProfile.savedStoryIds, item.id);

      return {
        ...currentProfile,
        savedStoryIds: nextSavedStoryIds,
      };
    });
    setTasteMessage(isCurrentlySaved ? "Removed from saved." : "Saved for this browser.");
  }, [tasteProfile.savedStoryIds]);

  const tuneStoryPreference = useCallback((item: BriefingItem, signal: TasteSignal) => {
    setTasteProfile((currentProfile) => tuneStory(currentProfile, item, signal));
    setTasteMessage(signal === "more" ? "Got it. Similar stories get a nudge up." : "Dialed down. Less of that.");
  }, []);

  const hideStory = useCallback((item: BriefingItem) => {
    setTasteProfile((currentProfile) => ({
      ...currentProfile,
      hiddenStoryIds: uniqueValues([item.id, ...currentProfile.hiddenStoryIds]),
      savedStoryIds: currentProfile.savedStoryIds.filter((storyId) => storyId !== item.id),
    }));
    setTasteMessage("Hidden from this browser.");
  }, []);

  useEffect(() => {
    loadEdition();
  }, [loadEdition]);

  useEffect(() => {
    try {
      const storedProfile = parseTasteProfile(window.localStorage.getItem(tasteStorageKey));
      setTasteProfile({
        ...storedProfile,
        lastVisitedAt: new Date().toISOString(),
      });
    } catch {
      setTasteProfile({
        ...createDefaultTasteProfile(),
        lastVisitedAt: new Date().toISOString(),
      });
    }

    setIsTasteLoaded(true);
  }, []);

  useEffect(() => {
    if (!isTasteLoaded) {
      return;
    }

    try {
      window.localStorage.setItem(tasteStorageKey, JSON.stringify(tasteProfile));
    } catch {
      setTasteMessage("Taste could not be saved in this browser.");
    }
  }, [isTasteLoaded, tasteProfile]);

  useEffect(() => {
    if (!tasteMessage) {
      return;
    }

    const timer = window.setTimeout(() => setTasteMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [tasteMessage]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!edition || isLoading) {
      return;
    }

    if (new Date(edition.nextDropAt).getTime() - now <= 0) {
      loadEdition({ refresh: true });
    }
  }, [edition, isLoading, loadEdition, now]);

  if (isLoading && !edition) {
    return <LoadingBriefing />;
  }

  const countdownMs = edition ? new Date(edition.nextDropAt).getTime() - now : 0;
  const unhiddenStories = edition
    ? edition.topStories.filter((item) => !tasteProfile.hiddenStoryIds.includes(item.id))
    : [];
  const hiddenCount = edition ? edition.topStories.length - unhiddenStories.length : 0;
  const savedCount = tasteProfile.savedStoryIds.length;
  const hasTaste = Boolean(
    hiddenCount ||
      savedCount ||
      tasteProfile.likedStoryIds.length ||
      tasteProfile.dislikedStoryIds.length ||
      Object.values(tasteProfile.categoryWeights).some((weight) => weight !== 0) ||
      Object.values(tasteProfile.sourceWeights).some((weight) => weight !== 0) ||
      Object.values(tasteProfile.topicWeights).some((weight) => weight !== 0)
  );
  const categoryCounts = unhiddenStories.reduce(
    (counts, item) => {
      counts[item.category] += 1;
      return counts;
    },
    { omg: 0, lol: 0, fyi: 0 } satisfies Record<BriefingCategory, number>
  );
  const filteredStories =
    storyFilter === "all" ? unhiddenStories : unhiddenStories.filter((item) => item.category === storyFilter);
  const visibleStories = filteredStories
    .map((item, index) => ({
      item,
      index,
      tasteScore: storyTasteScore(item, tasteProfile),
    }))
    .sort((a, b) => b.tasteScore - a.tasteScore || a.index - b.index)
    .map(({ item }) => item);

  return (
    <main className="min-h-screen bg-zinc-100 text-zinc-950">
      <header className="border-b-2 border-zinc-950 bg-zinc-950 text-white">
        <div className="mx-auto grid max-w-6xl gap-5 px-5 py-5 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <h1 className="mt-1 max-w-4xl text-4xl font-black leading-none md:text-6xl">
              <span className="text-[#ff2b2b]">OMG.</span>{" "}
              <span className="text-[#b7ff00]">LOL.</span>{" "}
              <span className="text-[#00d5e5]">FYI.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-zinc-400 md:text-base">
              AI news that knows when to panic, when to laugh, and when to save the link.
            </p>
          </div>
          <div className="flex flex-col gap-2 md:items-end">
            {edition && (
              <div className="min-w-56 rounded-md border border-white/15 bg-white/[0.06] px-4 py-3 text-right">
                <p className="text-xs font-black uppercase tracking-normal text-zinc-400">Next drop in</p>
                <p className="font-mono text-3xl font-black leading-none text-[#b7ff00] md:text-4xl">
                  {formatCountdown(countdownMs)}
                </p>
                <p className="mt-1 text-xs font-semibold text-zinc-400">
                  Updated {formatRelativeTime(edition.generatedAt)}. Drops at {formatTime(edition.nextDropAt)}.
                </p>
                <div className={`scan-ribbon mt-3 ${isLoading ? "is-scanning" : ""}`}>
                  <button
                    onClick={() => loadEdition({ refresh: true })}
                    disabled={isLoading}
                    className="relative z-10 w-full rounded-md bg-white px-3 py-2 text-sm font-black text-zinc-950 transition hover:bg-[#b7ff00] disabled:cursor-not-allowed"
                  >
                    {isLoading ? "Scanning" : "Scan now"}
                  </button>
                </div>
                {scanMessage && (
                  <p className="mt-2 text-xs font-bold text-zinc-300" role="status">
                    {scanMessage}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {error && (
        <section className="mx-auto max-w-6xl px-5 pt-5">
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
            {error}
          </div>
        </section>
      )}

      {edition && (
        <section className="mx-auto max-w-6xl px-5 py-4">
          <div className="mb-3 grid gap-2 md:grid-cols-3">
            {(["omg", "lol", "fyi"] as BriefingCategory[]).map((category) => {
              const mark = categoryMarks[category];
              const isActive = storyFilter === category;

              return (
                <button
                  key={category}
                  onClick={() => setStoryFilter((currentFilter) => (currentFilter === category ? "all" : category))}
                  className={`border text-left transition ${
                    isActive
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-300 bg-white text-zinc-950 hover:border-zinc-950"
                  }`}
                >
                  <div className={`h-1 ${mark.accent}`} />
                  <div className="px-3 py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-2xl font-black">{mark.label}</p>
                      <p className={`text-xs font-black uppercase tracking-normal ${isActive ? "text-zinc-400" : "text-zinc-500"}`}>
                        {categoryCounts[category]} signals
                      </p>
                    </div>
                    <p className={`mt-1 text-xs font-black uppercase tracking-normal ${isActive ? "text-zinc-400" : "text-zinc-500"}`}>
                      {mark.line}
                    </p>
                    <p className={`mt-1 text-sm font-semibold leading-5 ${isActive ? "text-zinc-300" : "text-zinc-600"}`}>
                      {mark.point}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="border-y-2 border-zinc-950 bg-white px-4">
            <div className="grid gap-4 border-b border-zinc-800 bg-zinc-950 px-4 py-4 text-white md:grid-cols-[140px_1fr]">
              <div>
                <p className="text-xs font-black uppercase tracking-normal text-zinc-400">Editor&apos;s take</p>
                <p className="mt-2 text-[11px] font-bold uppercase tracking-normal text-zinc-500">
                  Filed {formatPublishedDate(edition.take.filedAt)}
                </p>
                <div className="mt-2 h-1.5 w-20 bg-[#ff2b2b]" />
              </div>
              <div>
                <p className="max-w-4xl text-xl font-black leading-tight text-white md:text-2xl">{edition.take.headline}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-black uppercase tracking-normal text-zinc-400">
                  <span>{edition.take.signalCount} signals in play</span>
                  <span>{edition.take.sourceCount} sources in stack</span>
                </div>
                <p className="mt-1 max-w-4xl text-xs font-semibold leading-5 text-zinc-500">
                  Built from {formatSourceRollcall(edition.take.sources)}.
                </p>
                <p className="mt-2 max-w-4xl text-sm leading-6 text-zinc-300 md:text-base">{edition.take.body}</p>
              </div>
            </div>
            <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-sm font-bold text-zinc-600">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  Showing {visibleStories.length} of {edition.topStories.length} signals from {edition.sources.length} sources.{" "}
                  {hasTaste
                    ? `${savedCount} saved, ${hiddenCount} hidden. Taste lives on this browser.`
                    : "Use the story buttons to tune this browser."}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {tasteMessage && (
                    <span className="rounded-sm border border-zinc-950 bg-zinc-950 px-3 py-1 text-xs font-black text-[#b7ff00]" role="status">
                      {tasteMessage}
                    </span>
                  )}
                  {hasTaste && (
                    <button
                      onClick={resetTasteProfile}
                      className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-black text-zinc-700 transition hover:border-zinc-950 hover:text-zinc-950"
                    >
                      Reset taste
                    </button>
                  )}
                  <button
                    onClick={() => setStoryFilter("all")}
                    disabled={storyFilter === "all"}
                    className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-black text-zinc-700 transition hover:border-zinc-950 hover:text-zinc-950 disabled:cursor-default disabled:opacity-50 disabled:hover:border-zinc-300 disabled:hover:text-zinc-700"
                  >
                    All signals
                  </button>
                </div>
              </div>
            </div>

            {visibleStories.length === 0 && (
              <div className="border-b-2 border-zinc-950 px-4 py-10">
                <p className="text-3xl font-black leading-tight">Nothing in this lane right now.</p>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-zinc-600">
                  Switch back to all signals or reset taste if you hid too much. The machine is obedient, sometimes rudely so.
                </p>
              </div>
            )}

            {visibleStories.map((item, index) => (
              <div key={item.id} id={`story-${item.id}`}>
                <StoryItem
                  item={item}
                  isDisliked={tasteProfile.dislikedStoryIds.includes(item.id)}
                  isLead={index === 0}
                  isLiked={tasteProfile.likedStoryIds.includes(item.id)}
                  isNew={newStoryIds.has(item.id)}
                  isSaved={tasteProfile.savedStoryIds.includes(item.id)}
                  onHide={() => hideStory(item)}
                  onSave={() => toggleSavedStory(item)}
                  onSignal={(signal) => tuneStoryPreference(item, signal)}
                />
              </div>
            ))}
          </div>

          <footer className="py-5 text-sm text-zinc-500">
            Sources: {edition.sources.join(", ")}
          </footer>
        </section>
      )}
    </main>
  );
}
