// Synthetic refund-agent decision log for the hero lens. Seeded so server and client render identically.
export type Decision = {
  id: string;
  amount: string;
  order: string;
  bad: boolean;
  reason: string;
};

const reasons = [
  "no return receipt",
  "outside 30-day window",
  "refund exceeds order total",
  "item never shipped back",
  "duplicate refund",
];

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeDecisions(count: number, seed = 42): Decision[] {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, (_, i) => {
    const bad = rand() < 0.2;
    const cents = Math.floor(rand() * (bad ? 140000 : 18000)) + 900;
    return {
      id: `dec_${(0x8f00 + i * 7).toString(16)}`,
      amount: `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
      order: `ord_${4400 + Math.floor(rand() * 600)}`,
      bad,
      reason: bad ? reasons[Math.floor(rand() * reasons.length)] : "within policy",
    };
  });
}
