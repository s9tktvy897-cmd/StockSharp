import type { Module } from "../router.ts";
import * as blocks from "./blocks.ts";
import * as breadth from "./breadth.ts";
import * as candles from "./candles.ts";
import * as company from "./company.ts";
import * as daily from "./daily.ts";
import * as deals from "./deals.ts";
import * as earnings from "./earnings.ts";
import * as economy from "./economy.ts";
import * as feed from "./feed.ts";
import * as funds from "./funds.ts";
import * as logout from "./logout.ts";
import * as macro from "./macro.ts";
import * as names from "./names.ts";
import * as news from "./news.ts";
import * as ownership from "./ownership.ts";
import * as quotes from "./quotes.ts";
import * as rate from "./rate.ts";
import * as search from "./search.ts";
import * as session from "./session.ts";
import * as state from "./state.ts";
import * as test from "./test.ts";
import * as widget from "./widget.ts";
import * as world from "./world.ts";
import * as kansen from "./kansen.ts";
import * as live from "./live.ts";

/** Every part of the server. A test checks that no file in this folder is missing here. */
export const MODULES: readonly Module[] = [blocks, breadth, candles, company, daily, deals, earnings, economy, feed, funds, kansen, live, logout, macro, names, news, ownership, quotes, rate, search, session, state, test, widget, world];
