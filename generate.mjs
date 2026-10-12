#!/usr/bin/env node
// Regenerates README.md from VibeKing's launch-directory feed.
//
//   node generate.mjs                      # fetch the live feed
//   node generate.mjs --feed <url|file>    # another URL or a local JSON file
//   VK_FEED_URL=<url> node generate.mjs
//
// The feed is the same data as https://vibeking.fun/launch: every fact is read
// from each directory's own page on the date in `checked`. This script only
// formats it; it never adds or changes a fact.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DEFAULT_FEED = "https://vibeking.fun/launch/directories.json";
const HUB = "https://vibeking.fun/launch";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "README.md");

const CATEGORY_ORDER = ["ai", "dev", "saas", "general", "niche"];
const CATEGORY_TITLE = {
  ai: "AI tool directories",
  dev: "Developer tools",
  saas: "SaaS and B2B software",
  general: "General launch boards and startup directories",
  niche: "Niche directories"
};
const FORMAT_LABEL = { board: "Launch board", directory: "Directory" };

function argFeed() {
  const i = process.argv.indexOf("--feed");
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  return process.env.VK_FEED_URL || DEFAULT_FEED;
}

async function loadFeed(src) {
  if (/^https?:\/\//i.test(src)) {
    const res = await fetch(src, { headers: { "User-Agent": "awesome-launch-directories-generator", Accept: "application/json" } });
    if (!res.ok) throw new Error(`Feed request failed: HTTP ${res.status} from ${src}`);
    return res.json();
  }
  return JSON.parse(await readFile(src, "utf8"));
}

function validate(feed) {
  if (!feed || !Array.isArray(feed.directories)) throw new Error("Feed has no `directories` array");
  if (feed.directories.length < 10) throw new Error(`Feed has only ${feed.directories.length} directories; refusing to overwrite README`);
  for (const d of feed.directories) {
    for (const k of ["name", "url", "category", "format", "checked"]) {
      if (!d[k]) throw new Error(`Directory ${d.name || "(unnamed)"} is missing \`${k}\``);
    }
    if (!/^https:\/\//.test(d.url)) throw new Error(`Directory ${d.name} has a non-https url`);
  }
  return feed;
}

/** Markdown table cell: no pipes, no newlines. */
function cell(v) {
  if (v === null || v === undefined || v === "") return "Not stated";
  return String(v).replace(/\|/g, "/").replace(/\s+/g, " ").trim();
}

function yesNo(v) {
  if (v === true) return "Yes";
  if (v === false) return "No";
  return "Not stated";
}

function authority(d) {
  return d.statedAuthority ? `${d.statedAuthority.label} (stated by the site)` : "—";
}

function row(d) {
  const name = `[${cell(d.name)}](${d.url})`;
  const more = d.guide ? `[guide](${d.guide})` : d.sources && d.sources[0] ? `[source](${d.sources[0].url})` : "";
  const badge = d.freeAvailable === false ? "No free tier" : yesNo(d.badgeRequired);
  return `| ${name} | ${FORMAT_LABEL[d.format] || cell(d.format)} | ${cell(d.freeOption)} | ${cell(d.freeWait)} | ${cell(d.cheapestPaid)} | ${badge} | ${authority(d)} | ${cell(d.lastChecked || d.checked)} | ${more} |`;
}

/** Listed tier: lighter check, so only the description and the stated price model. */
function listedRow(d, niches) {
  const name = `[${cell(d.name)}](${d.url})`;
  const niche = d.niche ? ` (${niches[d.niche] || d.niche})` : "";
  const submit = d.submitUrl ? `[submit](${d.submitUrl})` : "";
  return `| ${name}${niche} | ${cell(d.description)} | ${cell(d.freeOption)} | ${authority(d)} | ${cell(d.lastChecked || d.checked)} | ${submit} |`;
}

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function render(feed) {
  const dirs = [...feed.directories].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const groups = CATEGORY_ORDER.map((c) => [c, dirs.filter((d) => d.category === c)]).filter(([, list]) => list.length);
  const other = dirs.filter((d) => !CATEGORY_ORDER.includes(d.category));
  if (other.length) groups.push(["other", other]);
  const checkedDates = [...new Set(dirs.map((d) => d.checked))].sort();
  const isVerified = (d) => (d.tier || "verified") === "verified";
  const verified = dirs.filter(isVerified);
  const listed = dirs.filter((d) => d.tier === "listed");
  const freeCount = verified.filter((d) => d.freeAvailable === true).length;
  const noBadgeCount = verified.filter((d) => d.freeAvailable === true && d.badgeRequired === false).length;
  const niches = feed.niches || {};

  const head = "| Directory | Format | Free option | Free-tier wait | Cheapest paid | Badge or link-back required (free tier) | DR (stated by the site) | Last checked | More |\n|---|---|---|---|---|---|---|---|---|";
  const lhead = "| Directory | What it is | Free or paid (as stated) | DR (stated by the site) | Last checked | Submit |\n|---|---|---|---|---|---|";
  const sections = groups.map(([c, list]) => {
    const v = list.filter(isVerified);
    const l = list.filter((d) => d.tier === "listed");
    const vt = v.length ? `### Verified\n\n${head}\n${v.map(row).join("\n")}\n\n` : "";
    const lt = l.length ? `### Listed\n\n${lhead}\n${l.map((d) => listedRow(d, niches)).join("\n")}\n` : "";
    return `## ${CATEGORY_TITLE[c] || "Other"}\n\n${vt}${lt}`;
  }).join("\n");
  const toc = groups.map(([c, list]) => `- [${CATEGORY_TITLE[c] || "Other"}](#${slugify(CATEGORY_TITLE[c] || "Other")}) (${list.length})`).join("\n");

  return `# Awesome Launch Directories [![Awesome](https://awesome.re/badge.svg)](https://awesome.re)

> ${dirs.length} places to launch an app, side project, SaaS or AI tool in 2026. ${verified.length} are **Verified**: the free option and its catch, the cheapest paid tier and whether the free tier wants a badge on your site, every fact from the directory's own page. ${listed.length} more are **Listed** after a lighter vetting check (live, recently active, real listings, a submit page, not a link farm).

The full comparison, with step-by-step guides, every paid tier, dofollow checks on live listings and filters, lives at **[vibeking.fun/launch](${HUB})**. This list is generated from the same data.

- ${freeCount} of the ${verified.length} Verified directories state a free option; ${noBadgeCount} of those state that the free tier needs no badge or link back.
- "DR (stated by the site)" is the domain rating a directory claims about itself on its own pages. It is not measured by us.
- "Not stated" means the directory's own pages do not say. Nothing here is estimated.
- Audience and traffic figures are left out on purpose: they are self-reported. See the guide for the ones directories publish.
- Last checked: ${checkedDates.join(" to ")}.

## Contents

${toc}
- [Contributing](#contributing)

${sections}
## Contributing

Spotted a price change, a dead site or a missing directory? Open an issue or pull request with a link to the directory's **own** pricing, submit or FAQ page. Changes are verified against that page before they are added, so please don't edit README.md by hand: it is regenerated monthly from the feed by \`generate.mjs\`.

Suggestions without a source link, and link farms or "submit to 500 directories" services, won't be added.

## Disclosure

This list is maintained by [VibeKing](https://vibeking.fun), which is itself a free directory for AI-built and indie products, so it is not ranked in the tables above.

<!-- Generated by generate.mjs from ${feed.url || HUB}. Do not edit by hand. -->
`;
}

async function main() {
  const src = argFeed();
  const feed = validate(await loadFeed(src));
  const md = render(feed);
  await writeFile(OUT, md, "utf8");
  process.stdout.write(`Wrote README.md: ${feed.directories.length} directories from ${src}\n`);
}

main().catch((err) => {
  process.stderr.write(`generate.mjs failed: ${err.message}\n`);
  process.exit(1);
});
