export type Placed = { key: string; x: number; y: number; /** 1 in the middle of the globe, 0 at its edge. */ depth: number; weight: number };
export type Callout = { key: string; side: "left" | "right" };

/**
 * Chooses which places get a card beside the globe. A card stays until its place turns away or crosses to the other
 * side, so the cards do not jump around; free seats go to the places with the most news. Cards on one side are in the
 * order of their places, so the lines do not cross.
 */
export function chooseCallouts(before: readonly Callout[], placed: readonly Placed[], middle: number, seats: number): Callout[] {
  const at = new Map(placed.map((p) => [p.key, p]));
  const sideOf = (p: Placed) => (p.x < middle ? "left" : "right");
  const slack = 40;
  const chosen = before.filter((c) => {
    const p = at.get(c.key);
    return p !== undefined && p.depth > 0.15 && (c.side === "left" ? p.x < middle + slack : p.x > middle - slack);
  });
  for (const p of [...placed].sort((a, b) => b.weight - a.weight)) {
    if (p.depth < 0.3 || chosen.some((c) => c.key === p.key)) continue;
    const side = sideOf(p);
    if (chosen.filter((c) => c.side === side).length < seats) chosen.push({ key: p.key, side });
  }
  return chosen.sort((a, b) => a.side.localeCompare(b.side) || at.get(a.key)!.y - at.get(b.key)!.y);
}
