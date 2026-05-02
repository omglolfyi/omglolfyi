"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type AccessStatus } from "@/lib/source-access";

type EditionType = "am" | "pm";
type BriefingCategory = "omg" | "lol" | "fyi";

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
  skippedStoryIds: string[];
  categoryWeights: Record<BriefingCategory, number>;
  sourceWeights: Record<string, number>;
  topicWeights: Record<string, number>;
  trainingActions: number;
  lastVisitedAt: string | null;
}

type TasteSignal = "more" | "less";
type DeckAction = TasteSignal;

interface DragState {
  pointerId: number | null;
  startX: number;
  startY: number;
  x: number;
  y: number;
  isDragging: boolean;
}

const emptyDragState: DragState = {
  pointerId: null,
  startX: 0,
  startY: 0,
  x: 0,
  y: 0,
  isDragging: false,
};

const tasteStorageKey = "omglolfyi:taste:v1";
const swipeHintStorageKey = "omglolfyi:swipe-hint-swipes:v2";
const swipeHintDismissAfter = 3;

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
  { label: string; className: string }
> = {
  omg: {
    label: "OMG",
    className: "border-[#ff2b2b] bg-[#ff2b2b] text-white",
  },
  lol: {
    label: "LOL",
    className: "border-[#b7ff00] bg-[#b7ff00] text-zinc-950",
  },
  fyi: {
    label: "FYI",
    className: "border-[#00a7b5] bg-[#00a7b5] text-white",
  },
};

function createDefaultTasteProfile(): TasteProfile {
  return {
    savedStoryIds: [],
    hiddenStoryIds: [],
    likedStoryIds: [],
    dislikedStoryIds: [],
    skippedStoryIds: [],
    categoryWeights: { omg: 0, lol: 0, fyi: 0 },
    sourceWeights: {},
    topicWeights: {},
    trainingActions: 0,
    lastVisitedAt: null,
  };
}

function uniqueValues(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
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
      skippedStoryIds: normalizeStringArray(parsedProfile.skippedStoryIds),
      categoryWeights: normalizeCategoryWeights(parsedProfile.categoryWeights),
      sourceWeights: normalizeWeightRecord(parsedProfile.sourceWeights),
      topicWeights: normalizeWeightRecord(parsedProfile.topicWeights),
      trainingActions:
        typeof parsedProfile.trainingActions === "number" && Number.isFinite(parsedProfile.trainingActions)
          ? Math.max(0, Math.floor(parsedProfile.trainingActions))
          : 0,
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
    skippedStoryIds: profile.skippedStoryIds.filter((storyId) => storyId !== item.id),
    trainingActions: profile.trainingActions + 1,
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

function deckActionMessage(action: DeckAction): string {
  if (action === "more") return "Agent training saved. Similar AI stories move up.";
  if (action === "less") return "Agent training saved. This angle gets dialed down.";
  return "Agent training saved.";
}

function mostTrainedCategory(profile: TasteProfile): BriefingCategory | null {
  const entries = Object.entries(profile.categoryWeights) as [BriefingCategory, number][];
  const [category, weight] = entries.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0] ?? [];

  return category && weight !== 0 ? category : null;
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

function DeckProgress({ current, total }: { current: number; total: number }) {
  const percent = total > 0 ? Math.min(100, Math.max(0, (current / total) * 100)) : 0;

  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200"
      aria-label={`Story ${current} of ${total}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={current}
    >
      <div
        className="h-full rounded-full bg-zinc-950 transition-[width] duration-300 ease-out"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function StoryDeckCard({
  drag,
  exitAction,
  item,
  isNew,
  onDragCancel,
  onDragEnd,
  onDragMove,
  onDragStart,
  onMouseEnd,
  onMouseMove,
  onMouseStart,
  onTouchEnd,
  onTouchMove,
  onTouchStart,
}: {
  drag: DragState;
  exitAction: DeckAction | null;
  item: BriefingItem;
  isNew: boolean;
  onDragCancel: () => void;
  onDragEnd: (event: React.PointerEvent<HTMLElement>) => void;
  onDragMove: (event: React.PointerEvent<HTMLElement>) => void;
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
  onMouseEnd: () => void;
  onMouseMove: (event: React.MouseEvent<HTMLElement>) => void;
  onMouseStart: (event: React.MouseEvent<HTMLElement>) => void;
  onTouchEnd: () => void;
  onTouchMove: (event: React.TouchEvent<HTMLElement>) => void;
  onTouchStart: (event: React.TouchEvent<HTMLElement>) => void;
}) {
  const hasImage = Boolean(item.image);
  const dragPower = Math.min(1, Math.abs(drag.x) / 160);
  const activeDirection = exitAction ?? (drag.x > 0 ? "more" : drag.x < 0 ? "less" : null);
  const rotate = exitAction ? (exitAction === "more" ? 22 : -22) : drag.x / 28;
  const categoryGlow = item.category === "omg" ? "#ff2b2b" : item.category === "lol" ? "#b7ff00" : "#00a7b5";
  const transform = exitAction
    ? `translate3d(${exitAction === "more" ? "115vw" : "-115vw"}, ${drag.y * 0.25}px, 0) rotate(${rotate}deg)`
    : `translate3d(${drag.x}px, ${drag.y * 0.25}px, 0) rotate(${rotate}deg)`;

  return (
    <article
      className="relative h-[clamp(420px,calc(100dvh-185px-env(safe-area-inset-bottom)),720px)] cursor-grab touch-none select-none overflow-hidden rounded-[28px] border border-white/10 bg-zinc-950 shadow-[0_28px_80px_rgba(0,0,0,0.38)] active:cursor-grabbing md:h-[min(74svh,720px)]"
      style={{
        transform,
        opacity: exitAction ? 0 : 1,
        transition: drag.isDragging && !exitAction ? "none" : "transform 280ms cubic-bezier(.2,.85,.25,1), opacity 220ms ease",
      }}
      onMouseDown={onMouseStart}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseEnd}
      onMouseLeave={onMouseEnd}
      onPointerDown={onDragStart}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragCancel}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-[#ff2b2b]/35 to-transparent transition-opacity"
        style={{ opacity: activeDirection === "less" ? Math.max(0.24, dragPower) : 0.18 }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-[#b7ff00]/40 to-transparent transition-opacity"
        style={{ opacity: activeDirection === "more" ? Math.max(0.24, dragPower) : 0.18 }}
      />
      {hasImage ? (
        // RSS images come from arbitrary publisher/CDN hosts, so use a normal image instead of Next's host allowlist.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.image ?? ""}
          alt={item.title}
          loading="eager"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover saturate-125 contrast-110"
          draggable={false}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(circle at 24% 18%, ${categoryGlow}66, transparent 34%), radial-gradient(circle at 80% 8%, ${categoryGlow}44, transparent 30%), linear-gradient(145deg, #09090b 0%, #18181b 48%, #050505 100%)`,
          }}
        />
      )}

      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.1)_0%,rgba(0,0,0,0.18)_34%,rgba(0,0,0,0.9)_100%)]" />
      <div
        className={`pointer-events-none absolute left-6 top-6 z-20 rounded-full border px-5 py-2 text-sm font-black uppercase tracking-normal shadow-2xl transition ${
          activeDirection === "more"
            ? "border-[#b7ff00] bg-[#b7ff00] text-zinc-950"
            : "border-[#ff2b2b] bg-[#ff2b2b] text-white"
        }`}
        style={{
          opacity: exitAction ? 1 : dragPower,
          transform: `rotate(${activeDirection === "more" ? "-8deg" : "8deg"})`,
        }}
      >
        {activeDirection === "more" ? "More" : "Less"}
      </div>

      <div
        className={`pointer-events-none absolute left-1/2 top-1/2 z-20 grid h-20 w-20 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-4xl font-black shadow-2xl backdrop-blur transition ${
          activeDirection === "more"
            ? "border-[#b7ff00]/70 bg-[#b7ff00] text-zinc-950"
            : "border-white/20 bg-black/55 text-white"
        }`}
        style={{
          opacity: dragPower,
          transform: `translate(-50%, -50%) scale(${0.82 + dragPower * 0.32}) rotate(${
            activeDirection === "more" ? "-8deg" : "8deg"
          })`,
        }}
        aria-hidden="true"
      >
        {activeDirection === "more" ? "♥" : "×"}
      </div>

      <div className="absolute left-5 right-5 top-5 z-10 flex flex-wrap items-center gap-2">
        {isNew && (
          <span className="rounded-full border border-white/20 bg-white/90 px-3 py-1 text-xs font-black text-zinc-950">
            NEW
          </span>
        )}
        <CategoryMark category={item.category} />
        <span className="rounded-full border border-white/15 bg-black/35 px-3 py-1 text-xs font-black uppercase text-white backdrop-blur">
          {item.source}
        </span>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-10 p-5 text-white md:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs font-black uppercase tracking-normal text-white/65">
          <span>{formatPublishedDate(item.publishedAt)}</span>
          <span>{item.agentGenerated ? "Agent brief" : "RSS brief"}</span>
        </div>

        <h2 className="story-title-clamp text-4xl font-black leading-none tracking-normal text-white md:text-5xl">
          {item.title}
        </h2>

        <div className="story-summary-clamp mt-4 space-y-2 text-sm font-semibold leading-6 text-white/82 md:text-base">
          {(item.brief?.length ? item.brief.slice(0, 2) : [item.summary]).map((paragraph, paragraphIndex) => (
            <p key={paragraphIndex}>{paragraph}</p>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <a
            href={item.link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
            onMouseMove={(event) => event.stopPropagation()}
            onMouseUp={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerMove={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onTouchMove={(event) => event.stopPropagation()}
            onTouchEnd={(event) => event.stopPropagation()}
            className="rounded-full border border-white/25 bg-white px-4 py-2 text-xs font-black uppercase tracking-normal text-zinc-950 transition hover:bg-[#b7ff00]"
          >
            Read
          </a>
        </div>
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
  const [, setScanMessage] = useState<string | null>(null);
  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(() => createDefaultTasteProfile());
  const [isTasteLoaded, setIsTasteLoaded] = useState(false);
  const [tasteMessage, setTasteMessage] = useState<string | null>(null);
  const [reviewedStoryIds, setReviewedStoryIds] = useState<Set<string>>(() => new Set());
  const [drag, setDrag] = useState<DragState>(emptyDragState);
  const [exitAction, setExitAction] = useState<DeckAction | null>(null);
  const [swipeHintSwipes, setSwipeHintSwipes] = useState(swipeHintDismissAfter);
  const latestEditionRef = useRef<DailyEdition | null>(null);
  const dragRef = useRef<DragState>(emptyDragState);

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
    setReviewedStoryIds(new Set());
    setTasteMessage("Curation reset.");
  }, []);

  const commitDrag = useCallback((nextDrag: DragState) => {
    dragRef.current = nextDrag;
    setDrag(nextDrag);
  }, []);

  const recordSwipeHintProgress = useCallback(() => {
    setSwipeHintSwipes((currentCount) => {
      const nextCount = Math.min(swipeHintDismissAfter, currentCount + 1);
      try {
        window.localStorage.setItem(swipeHintStorageKey, String(nextCount));
      } catch {
        // Non-critical: the hint can safely reappear if storage is unavailable.
      }
      return nextCount;
    });
  }, []);

  const movePastStory = useCallback((item: BriefingItem) => {
    setReviewedStoryIds((currentIds) => new Set([...currentIds, item.id]));
    commitDrag(emptyDragState);
    setExitAction(null);
  }, [commitDrag]);

  const applyDeckAction = useCallback(
    (item: BriefingItem, action: DeckAction) => {
      setTasteProfile((currentProfile) => tuneStory(currentProfile, item, action));
      setTasteMessage(deckActionMessage(action));
      movePastStory(item);
    },
    [movePastStory]
  );

  const throwCard = useCallback(
    (item: BriefingItem, action: DeckAction) => {
      if (exitAction) {
        return;
      }

      recordSwipeHintProgress();
      setExitAction(action);
      window.setTimeout(() => applyDeckAction(item, action), 260);
    },
    [applyDeckAction, recordSwipeHintProgress, exitAction]
  );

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
    try {
      const storedCount = Number.parseInt(window.localStorage.getItem(swipeHintStorageKey) ?? "0", 10);
      setSwipeHintSwipes(Number.isFinite(storedCount) ? Math.min(swipeHintDismissAfter, Math.max(0, storedCount)) : 0);
    } catch {
      setSwipeHintSwipes(0);
    }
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

  useEffect(() => {
    setReviewedStoryIds(new Set());
    commitDrag(emptyDragState);
    setExitAction(null);
  }, [commitDrag, edition?.id]);

  const handleDragStart = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "pen" || event.button !== 0) {
      return;
    }

    if ((event.target as HTMLElement).closest("a")) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    commitDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: 0,
      y: 0,
      isDragging: true,
    });
  }, [commitDrag]);

  const handleDragMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const currentDrag = dragRef.current;
    if (event.pointerType !== "pen" || !currentDrag.isDragging || currentDrag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    commitDrag({
      ...currentDrag,
      x: event.clientX - currentDrag.startX,
      y: event.clientY - currentDrag.startY,
    });
  }, [commitDrag]);

  const handleDragCancel = useCallback(() => {
    commitDrag(emptyDragState);
  }, [commitDrag]);

  const handleMouseStart = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("a")) {
      return;
    }

    event.preventDefault();
    commitDrag({
      pointerId: null,
      startX: event.clientX,
      startY: event.clientY,
      x: 0,
      y: 0,
      isDragging: true,
    });
  }, [commitDrag]);

  const handleMouseMove = useCallback((event: React.MouseEvent<HTMLElement>) => {
    const currentDrag = dragRef.current;
    if (!currentDrag.isDragging) {
      return;
    }

    event.preventDefault();
    commitDrag({
      ...currentDrag,
      x: event.clientX - currentDrag.startX,
      y: event.clientY - currentDrag.startY,
    });
  }, [commitDrag]);

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("a")) {
      return;
    }

    const touch = event.touches[0];
    if (!touch) {
      return;
    }

    commitDrag({
      pointerId: null,
      startX: touch.clientX,
      startY: touch.clientY,
      x: 0,
      y: 0,
      isDragging: true,
    });
  }, [commitDrag]);

  const handleTouchMove = useCallback((event: React.TouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    if (!touch) {
      return;
    }

    const currentDrag = dragRef.current;
    if (!currentDrag.isDragging) {
      return;
    }

    const x = touch.clientX - currentDrag.startX;
    const y = touch.clientY - currentDrag.startY;

    if (Math.abs(x) > 8 && Math.abs(x) > Math.abs(y) && event.cancelable) {
      event.preventDefault();
    }

    commitDrag({
      ...currentDrag,
      x,
      y,
    });
  }, [commitDrag]);

  if (isLoading && !edition) {
    return <LoadingBriefing />;
  }

  const unhiddenStories = edition
    ? edition.topStories.filter((item) => !tasteProfile.hiddenStoryIds.includes(item.id))
    : [];
  const hasTaste = Boolean(
    tasteProfile.hiddenStoryIds.length ||
      tasteProfile.savedStoryIds.length ||
      tasteProfile.likedStoryIds.length ||
      tasteProfile.dislikedStoryIds.length ||
      tasteProfile.skippedStoryIds.length ||
      Object.values(tasteProfile.categoryWeights).some((weight) => weight !== 0) ||
      Object.values(tasteProfile.sourceWeights).some((weight) => weight !== 0) ||
      Object.values(tasteProfile.topicWeights).some((weight) => weight !== 0)
  );
  const visibleStories = unhiddenStories
    .map((item, index) => ({
      item,
      index,
      tasteScore: storyTasteScore(item, tasteProfile),
    }))
    .sort((a, b) => b.tasteScore - a.tasteScore || a.index - b.index)
    .map(({ item }) => item);
  const deckStories = visibleStories.filter((item) => !reviewedStoryIds.has(item.id));
  const currentStory = deckStories[0] ?? null;
  const nextStory = deckStories[1] ?? null;
  const completedCount = visibleStories.length - deckStories.length;
  const progressCurrent = visibleStories.length > 0 ? Math.min(visibleStories.length, completedCount + 1) : 0;
  const trainedCategory = mostTrainedCategory(tasteProfile);
  const shouldShowSwipeHint = swipeHintSwipes < swipeHintDismissAfter;

  const handleDeckDragEnd = (event: React.PointerEvent<HTMLElement>) => {
    const currentDrag = dragRef.current;
    if (currentDrag.pointerId === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (!currentStory) {
      commitDrag(emptyDragState);
      return;
    }

    if (Math.abs(currentDrag.x) >= 120) {
      throwCard(currentStory, currentDrag.x > 0 ? "more" : "less");
      return;
    }

    commitDrag(emptyDragState);
  };

  const handleDeckMouseEnd = () => {
    const currentDrag = dragRef.current;
    if (!currentDrag.isDragging) {
      return;
    }

    if (!currentStory) {
      commitDrag(emptyDragState);
      return;
    }

    if (Math.abs(currentDrag.x) >= 90) {
      throwCard(currentStory, currentDrag.x > 0 ? "more" : "less");
      return;
    }

    commitDrag(emptyDragState);
  };

  const handleDeckTouchEnd = () => {
    const currentDrag = dragRef.current;
    if (!currentStory) {
      commitDrag(emptyDragState);
      return;
    }

    if (Math.abs(currentDrag.x) >= 90) {
      throwCard(currentStory, currentDrag.x > 0 ? "more" : "less");
      return;
    }

    commitDrag(emptyDragState);
  };

  const handleDeckKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!currentStory) {
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      throwCard(currentStory, "less");
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      throwCard(currentStory, "more");
    }

  };

  return (
    <main className="min-h-screen bg-[#f6f5f1] text-zinc-950">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-end justify-between gap-3 px-5 py-2.5 md:py-3">
          <div>
            <h1 className="flex flex-wrap items-center gap-1.5 text-2xl font-black leading-none md:gap-2 md:text-5xl">
              <span className="rounded-md bg-zinc-950 px-1.5 py-1 text-[#ff2b2b] md:px-2">OMG.</span>
              <span className="rounded-md bg-zinc-950 px-1.5 py-1 text-[#b7ff00] md:px-2">LOL.</span>
              <span className="rounded-md bg-zinc-950 px-1.5 py-1 text-[#00d5e5] md:px-2">FYI.</span>
            </h1>
            <p className="sr-only md:not-sr-only md:mt-1 md:text-sm md:font-semibold md:text-zinc-600">
              AI news, one card at a time.
            </p>
          </div>
          {edition && (
            <div className="hidden text-right md:block">
              <p className="text-xs font-black uppercase tracking-normal text-zinc-500">
                Updated {formatRelativeTime(edition.generatedAt)}
              </p>
              <p className="mt-1 text-sm font-bold text-zinc-700">{edition.sources.length} sources</p>
            </div>
          )}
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
        <section className="mx-auto max-w-[460px] px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 md:py-3">
          <div className="mb-3 rounded-2xl border border-zinc-200 bg-white/80 px-3 py-2 shadow-sm backdrop-blur">
            <div className="grid grid-cols-[1fr_auto] items-center gap-3">
              <div className="min-w-0 flex-1">
                <DeckProgress current={progressCurrent} total={Math.max(visibleStories.length, 1)} />
                <p className="mt-1 text-xs font-black text-zinc-700">
                  {visibleStories.length === 0
                    ? "No cards right now."
                    : `${progressCurrent} of ${visibleStories.length}`}
                  {tasteProfile.trainingActions > 0 ? ` · ${tasteProfile.trainingActions} trained` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={resetTasteProfile}
                disabled={!hasTaste}
                className="w-16 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-black text-zinc-700 transition hover:border-zinc-950 hover:text-zinc-950 disabled:invisible"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="mb-2 h-5 text-center">
            <p
              className={`text-[11px] font-black uppercase tracking-normal text-zinc-500 transition-opacity duration-200 ${
                shouldShowSwipeHint && currentStory ? "opacity-100" : "opacity-0"
              }`}
              aria-hidden={!shouldShowSwipeHint || !currentStory}
            >
              <span className="text-[#ff2b2b]">Swipe left for less</span>
              <span className="px-2 text-zinc-400">·</span>
              <span className="text-zinc-950">Swipe right for more</span>
            </p>
          </div>

          <div
            tabIndex={0}
            onKeyDown={handleDeckKeyDown}
            className="relative mx-auto max-w-[440px] outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 focus-visible:ring-offset-4"
          >
            {nextStory && (
              <>
                <div className="pointer-events-none absolute inset-x-5 top-3 z-0 h-[clamp(420px,calc(100dvh-185px-env(safe-area-inset-bottom)),720px)] rotate-3 rounded-[28px] border border-zinc-300 bg-white shadow-[4px_4px_0_#d4d4d8] md:h-[min(74svh,720px)]" />
                <div className="pointer-events-none absolute inset-x-8 top-6 z-0 h-[clamp(420px,calc(100dvh-185px-env(safe-area-inset-bottom)),720px)] rotate-6 rounded-[28px] border border-zinc-200 bg-white md:h-[min(74svh,720px)]" />
              </>
            )}

            {currentStory ? (
              <div
                key={currentStory.id}
                className={`swipe-card-enter relative z-10 ${shouldShowSwipeHint ? "swipe-card-hint" : ""}`}
              >
                <StoryDeckCard
                  drag={drag}
                  exitAction={exitAction}
                  item={currentStory}
                  isNew={newStoryIds.has(currentStory.id)}
                  onDragCancel={handleDragCancel}
                  onDragEnd={handleDeckDragEnd}
                  onDragMove={handleDragMove}
                  onDragStart={handleDragStart}
                  onMouseEnd={handleDeckMouseEnd}
                  onMouseMove={handleMouseMove}
                  onMouseStart={handleMouseStart}
                  onTouchEnd={handleDeckTouchEnd}
                  onTouchMove={handleTouchMove}
                  onTouchStart={handleTouchStart}
                />
              </div>
            ) : (
              <div className="rounded-lg border-2 border-zinc-950 bg-white px-5 py-12 text-center shadow-[8px_8px_0_#18181b]">
                <p className="text-3xl font-black leading-tight">You are caught up.</p>
                <p className="mx-auto mt-3 max-w-xl text-sm font-semibold leading-6 text-zinc-600">
                  Reset curation to review the deck again.
                </p>
                {trainedCategory && (
                  <p className="mt-4 text-xs font-black uppercase tracking-normal text-zinc-500">
                    Strongest signal: {categoryMarks[trainedCategory].label}
                  </p>
                )}
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewedStoryIds(new Set())}
                    className="rounded-md border-2 border-zinc-950 bg-zinc-950 px-4 py-3 text-sm font-black text-white"
                  >
                    Review again
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
