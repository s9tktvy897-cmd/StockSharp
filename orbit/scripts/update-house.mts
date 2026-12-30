/** Reads all trade reports of this year into server/data/house.json, so the server only has to add the new ones. */
import { writeFileSync } from "node:fs";
import { update } from "../server/sources/house.ts";

const { data, pending } = await update({ reports: {}, trades: [], unreadable: [] }, [new Date().getUTCFullYear()], 5000);
data.trades.sort((a, b) => a.join().localeCompare(b.join()));
data.unreadable.sort();
writeFileSync(new URL("../server/data/house.json", import.meta.url), JSON.stringify(data));
console.log(`${Object.keys(data.reports).length} reports, ${data.trades.length} trades, ${data.unreadable.length} on paper, ${pending} to do`);
