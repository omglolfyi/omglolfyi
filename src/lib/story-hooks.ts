export type StoryHookCategory = "omg" | "lol" | "fyi";

export const categoryEmoji: Record<StoryHookCategory, string> = {
  omg: "🚨",
  lol: "😂",
  fyi: "🧠",
};

export function imageHookForStory(input: {
  title: string;
  summary?: string;
  category: StoryHookCategory;
}): string {
  const text = `${input.title} ${input.summary ?? ""}`.toLowerCase();

  if (text.includes("stage-three") || text.includes("rogue ai agent") || text.includes("identity check")) {
    return "THE AGENT GOT THROUGH";
  }

  if (text.includes("supply-chain") || text.includes("unauthorized") || text.includes("sensitive data")) {
    return "WHO LET IT IN?";
  }

  if (text.includes("agent threat") || text.includes("agent threats")) {
    return "THE AGENT HAS RANGE";
  }

  if (text.includes("sora") || text.includes("leaving") || text.includes("exit")) {
    return text.includes("sora") ? "SIDE QUESTS AXED" : "EXECUTIVE EXIT";
  }

  if (text.includes("dairy queen") || text.includes("drive-thru") || text.includes("fast food")) {
    return "BOT WANTS FRIES";
  }

  if (text.includes("poetry camera") || text.includes("bad ai poetry")) {
    return "CAMERA WRITES POEMS";
  }

  if (text.includes("zoom") || text.includes("verify humans") || text.includes("imposters")) {
    return "PROVE YOU'RE HUMAN";
  }

  if (text.includes("orb") || text.includes("tinder") || text.includes("world id")) {
    return "THE ORB WANTS A DATE";
  }

  if (text.includes("trump") || text.includes("government") || text.includes("good graces")) {
    return "MODEL DIPLOMACY";
  }

  if (text.includes("figma") || text.includes("design")) {
    return "DESIGN GETS A BOT";
  }

  if (text.includes("chrome") || text.includes("skills") || text.includes("prompt")) {
    return "PROMPTS GET BUTTONS";
  }

  if (text.includes("salesforce") || text.includes("headless")) {
    return "AGENTS GET A DESK";
  }

  if (text.includes("permission") || text.includes("policy") || text.includes("approval")) {
    return "WHO GAVE IT KEYS?";
  }

  if (text.includes("agent")) {
    return input.category === "omg" ? "AGENTS WITH KEYS" : "AGENTS MOVE IN";
  }

  if (text.includes("data center") || text.includes("datacenter") || text.includes("gpu")) {
    return "THE COMPUTE BILL ARRIVES";
  }

  if (text.includes("model") || text.includes("gpt") || text.includes("claude") || text.includes("gemini")) {
    return "MODEL DRAMA";
  }

  if (text.includes("security") || text.includes("cyber") || text.includes("attack") || text.includes("breach")) {
    return "THE TRUST TEST";
  }

  if (text.includes("funding") || text.includes("valuation") || text.includes("$")) {
    return "MONEY TALKS";
  }

  if (input.category === "omg") {
    return "STAKES ARE UP";
  }

  if (input.category === "lol") {
    return "THE DEMO GOT WEIRD";
  }

  return "WHAT CHANGED";
}
