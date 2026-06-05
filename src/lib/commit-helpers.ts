export const todayISO = () => new Date().toISOString().slice(0, 10);

export const daysBetween = (a: string, b: string) => {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.round(ms / 86_400_000);
};

// Sentinel UUID used as partner_id when the user starts solo with an AI partner.
export const AI_PARTNER_ID = "00000000-0000-0000-0000-000000000a1a";

export const categoryLabel: Record<string, string> = {
  health: "Health",
  faith: "Faith",
  personal_growth: "Personal Growth",
};

export const reactionEmoji: Record<string, string> = {
  heart: "♥",
  fire: "✦",
  clap: "✶",
  muscle: "◆",
};
