export const todayISO = () => new Date().toISOString().slice(0, 10);

export const daysBetween = (a: string, b: string) => {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.round(ms / 86_400_000);
};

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
