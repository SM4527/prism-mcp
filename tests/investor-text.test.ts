import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pctWords, stakeText } from "../src/tools/signalprism/investor-text.js";
import { callTool, connectToFakeSignalPrism, type FakeSignalPrism, stopFakeSignalPrism } from "./helpers.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests edit arbitrary fixture JSON
type Json = any;
const read = (path: string): Json => JSON.parse(readFileSync(`fixtures/signalprism/${path}.json`, "utf8"));

let client: Client;
let fake: FakeSignalPrism;
beforeEach(async () => {
  ({ client, fake } = await connectToFakeSignalPrism());
  const investors = read("m10/investors");
  investors.investors.push({ ...investors.investors[0], slug: "joint-holder", displayName: "Joint Holder Partners (synthetic)" });
  fake.bodies["m10/investors"] = JSON.stringify(investors);
  fake.bodies["m10/investor-joint-holder"] = JSON.stringify(read("0.6.1/investor-joint-holder-handmade"));
});
afterEach(async () => {
  await client.close();
  await stopFakeSignalPrism(fake);
});

const profile = async () => (await callTool(client, "signalprism_investor_profile", { investor: "joint-holder" })).text;

describe("stake direction in words", () => {
  it.each([
    ["10", "10.1", "10% (down from 10.1%)"],
    ["40", "40", "40% (unchanged)"],
    ["40", "40.0", "40% (unchanged)"],
    ["46.7", "31.7", "46.7% (up from 31.7%)"],
    ["7.27", null, "7.27% (new stake)"],
    ["5", null, "5% (new stake)"],
    ["4.9", null, "4.9% (exit filing; earlier stake not on file)"],
    ["0", null, "0% (exit filing; earlier stake not on file)"],
  ])("%s after %s", (pct, prev, words) => {
    expect(pctWords(pct, prev)).toBe(words);
  });

  it.each(["4.9", "0"])("a %s%% stake with no earlier filing reads as an exit, without a second below-5%% note", (stakePct) => {
    const stake = { ...read("0.6.1/investor-joint-holder-handmade").stakes[0], stakePct, prevStakePct: null, open: false, isLegacy: false };
    const text = stakeText(stake);
    expect(text).toContain(`${stakePct}% (exit filing; earlier stake not on file) in `);
    expect(text).not.toContain("(over 5%)");
    expect(text).not.toContain("now below 5%");
    expect(text).not.toContain("new stake");
  });

  it("never prints a bare was", async () => {
    expect(await profile()).not.toMatch(/\(was /);
  });
});

describe("signalprism_investor_profile stake groups", () => {
  it("lists a joint-filing issuer once under open stakes, with its history beneath", async () => {
    const text = await profile();
    const open = text.slice(text.indexOf("Open stakes (5% or more):"), text.indexOf("Exited"));
    expect(open).toContain("6.28% (down from 8.06%) in Joint Test Corp (JNTX), filed 2026-12-10");
    expect(open).toContain("earlier filings: 8.06% (down from 9.45%), filed 2026-11-20; 9.45% (down from 12.55%), filed 2026-10-14; 12.55% (new stake), filed 2026-09-02");
    expect(open.match(/in Joint Test Corp/g)).toHaveLength(1);
    expect(open).toContain("40% (unchanged) in Quill Harbor Foods Inc (no ticker)");
    expect(open).toContain("7.27% (new stake) in Ridgeway Test Co (RDGW)");
  });

  it("puts exits and sizeless filings after the open stakes, in that order", async () => {
    const text = await profile();
    const [open, exited, unsized] = ["Open stakes (5% or more):", "Exited (now below 5%):", "Size not reported:"].map((h) => text.indexOf(h));
    expect(open).toBeGreaterThanOrEqual(0);
    expect(open).toBeLessThan(exited);
    expect(exited).toBeLessThan(unsized);
    const exitedText = text.slice(exited, unsized);
    expect(exitedText).toContain("4.1% (down from 8%)");
    expect(exitedText).not.toContain("(over 5%)");
    expect(text.slice(unsized)).toContain("older-format activist stake filing, details not parsed");
  });

  it("infers open from the newest filing when SignalPrism sends no open flag", async () => {
    const body = read("0.6.1/investor-joint-holder-handmade");
    for (const stake of body.stakes) delete stake.open;
    fake.bodies["m10/investor-joint-holder"] = JSON.stringify(body);
    const text = await profile();
    expect(text.slice(text.indexOf("Open stakes"), text.indexOf("Exited"))).toContain("6.28% (down from 8.06%)");
    expect(text.slice(text.indexOf("Exited"))).toContain("Cedar Test Corp");
  });
});

describe("signalprism_investor_profile 13F", () => {
  it("phrases weights as a share of the investor's portfolio and says what that means", async () => {
    const text = await profile();
    expect(text).toContain("18.8% of Joint Holder Partners (synthetic)'s 13F portfolio");
    expect(text).toContain("13F weights are shares of the investor's portfolio, not ownership of the company.");
    expect(text).not.toContain("reported portfolio");
  });

  it("marks a holding without a ticker and says how many of how many are shown", async () => {
    const text = await profile();
    expect(text).toContain("UNLISTED WIDGETS LTD (no ticker): 50,000 shares");
    expect(text).toContain("Showing the top 3 of 87 by value");
  });
});

describe("signalprism_investor_profile trades", () => {
  it("keeps bought or sold as the first word of each line", async () => {
    const lines = (await profile()).split("\n").filter((l) => /^(bought|sold)/.test(l));
    expect(lines).toHaveLength(2);
  });
});

describe("signalprism_investor_activity cut lists and last activity", () => {
  const activity = async () => (await callTool(client, "signalprism_investor_activity", { days: 400 })).text;

  it("says when stakes and trades are cut", async () => {
    const text = await activity();
    expect(text).toContain("showing latest 3 of 10 stake filings");
    expect(text).toContain("showing latest 3 of 5 Form 4 trades");
  });

  it("names the kind of the last activity, as a filing, while trade lines keep the trade date", async () => {
    const text = await activity();
    expect(text).toContain("last activity 2026-12-11 (Form 4 buy filed)");
    expect(text).toContain("IRONWOOD PACKAGING INC (IRWP) at $4.50 ($3,600,000) on 2026-12-09");
  });

  it.each([
    ["a 13F", (i: Json) => { i.lastActivity = i.latest13f.filedAt; }, "(13F filed)"],
    ["a 13D/A", (i: Json) => { i.lastActivity = i.recent.stakes[0].filedAt; i.recent.trades = []; }, "(13D/A filed)"],
    ["a Form 4 sell", (i: Json) => { i.recent.trades[0].side = "sell"; i.lastActivity = i.recent.trades[0].filedAt; i.recent.stakes = []; }, "(Form 4 sell filed)"],
    ["no match in the window", (i: Json) => { i.lastActivity = "2020-01-01"; }, null],
  ])("last activity from %s", async (_label, change, kind) => {
    const body = read("m10/investors");
    change(body.investors.find((i: Json) => i.slug === "sample-activist"));
    fake.bodies["m10/investors"] = JSON.stringify(body);
    const line = (await activity()).split("\n").find((l) => l.startsWith("Sample Activist"))!;
    const last = line.match(/last activity [^;]*/)![0];
    if (kind) expect(last).toContain(kind);
    else expect(last).toBe("last activity 2020-01-01");
  });
});

describe("no ticker", () => {
  it("never leaves an issuer without a ticker unmarked in stake lines", async () => {
    const text = await profile();
    expect(text).toContain("Quill Harbor Foods Inc (no ticker)");
  });
});
