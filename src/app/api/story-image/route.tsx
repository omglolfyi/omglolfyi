import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { getGeneratedStoryImage } from "@/lib/generated-story-image";
import { categoryEmoji, imageHookForStory } from "@/lib/story-hooks";

type Category = "omg" | "lol" | "fyi";

const categoryStyles: Record<
  Category,
  { label: string; background: string; accent: string; ink: string; secondary: string; soft: string }
> = {
  omg: {
    label: "OMG",
    background: "#ff2b2b",
    accent: "#111111",
    ink: "#111111",
    secondary: "#00d5e5",
    soft: "#ffe8e8",
  },
  lol: {
    label: "LOL",
    background: "#b7ff00",
    accent: "#111111",
    ink: "#111111",
    secondary: "#ff2b2b",
    soft: "#f5ffd9",
  },
  fyi: {
    label: "FYI",
    background: "#00d5e5",
    accent: "#111111",
    ink: "#111111",
    secondary: "#b7ff00",
    soft: "#ddfbff",
  },
};

function cleanText(value: string | null, fallback: string): string {
  return (value || fallback).replace(/\s+/g, " ").trim().slice(0, 120);
}

function kickerFor(category: Category): string {
  if (category === "omg") return "AI PANIC DESK";
  if (category === "lol") return "THE ABSURD FILE";
  return "NEED TO KNOW";
}

function splitHook(hook: string): string[] {
  const words = hook.split(" ");
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const nextLine = `${currentLine} ${word}`.trim();

    if (nextLine.length > 12 && currentLine) {
      lines.push(currentLine);
      currentLine = word;
      continue;
    }

    currentLine = nextLine;
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.slice(0, 3);
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category") as Category | null;
  const safeCategory = category && category in categoryStyles ? category : "fyi";
  const style = categoryStyles[safeCategory];
  const title = cleanText(searchParams.get("title"), "AI NEWS");
  const source = cleanText(searchParams.get("source"), "omglol.fyi");
  const kicker = kickerFor(safeCategory);
  const hook = imageHookForStory({ title, category: safeCategory });
  const hookLines = splitHook(hook);

  try {
    const generatedImage = await getGeneratedStoryImage({
      category: safeCategory,
      title,
      source,
    });

    if (generatedImage) {
      return new Response(new Uint8Array(generatedImage.data), {
        headers: {
          "Cache-Control": "public, max-age=86400, immutable",
          "Content-Type": generatedImage.mimeType,
        },
      });
    }
  } catch (error) {
    console.error("Generated story image failed, using fallback art:", error);
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: style.ink,
          color: style.ink,
          border: `24px solid ${style.ink}`,
          padding: 38,
          position: "relative",
          overflow: "hidden",
          fontFamily: "Arial",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 24,
            background: `linear-gradient(135deg, ${style.background} 0 45%, ${style.secondary} 45% 62%, ${style.soft} 62% 100%)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 24,
            background:
              "repeating-linear-gradient(0deg, rgba(17,17,17,0.12) 0 3px, transparent 3px 28px), repeating-linear-gradient(90deg, rgba(17,17,17,0.1) 0 3px, transparent 3px 28px)",
            opacity: 0.32,
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 70,
            bottom: 72,
            fontSize: 180,
            fontWeight: 900,
            opacity: 0.22,
          }}
        >
          {categoryEmoji[safeCategory]}
        </div>
        <div
          style={{
            alignItems: "center",
            background: "#ffffff",
            border: `8px solid ${style.ink}`,
            color: style.ink,
            display: "flex",
            justifyContent: "space-between",
            padding: "12px 18px",
            zIndex: 1,
          }}
        >
          <div style={{ fontSize: 46, fontWeight: 900 }}>{style.label}</div>
          <div style={{ fontSize: 24, fontWeight: 900 }}>{kicker}</div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            zIndex: 1,
          }}
        >
          <div
            style={{
              alignSelf: "flex-start",
              background: style.ink,
              color: "#ffffff",
              fontSize: 24,
              fontWeight: 900,
              padding: "8px 14px",
              textTransform: "uppercase",
            }}
          >
            {source}
          </div>
          <div
            style={{
              background: "#ffffff",
              border: `10px solid ${style.ink}`,
              boxShadow: `18px 18px 0 ${style.ink}`,
              color: style.ink,
              display: "flex",
              flexDirection: "column",
              fontSize: hookLines.length > 2 ? 82 : 96,
              fontWeight: 900,
              letterSpacing: 0,
              lineHeight: 0.88,
              maxWidth: 820,
              padding: "22px 24px 18px",
              textTransform: "uppercase",
            }}
          >
            {hookLines.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 960,
      emoji: "twemoji",
      headers: {
        "Cache-Control": "public, max-age=86400, immutable",
      },
    }
  );
}
