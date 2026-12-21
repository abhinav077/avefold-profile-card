// Saves the GitHub summary the page shows: node scripts/github-snapshot.js [out-file]
// Run every two hours by .github/workflows/github-snapshot.yml. With GITHUB_TOKEN set the
// calls are authenticated (1,000 an hour per repository in Actions); each run uses two.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fetchSummary } from "./github-api.js";
import { profile } from "../js/profile.js";

const out = process.argv[2] || "data/github.json";
const data = await fetchSummary(profile.githubUser, { token: process.env.GITHUB_TOKEN, timeoutMs: 30000 });

// Without the full-year calendar the summary is a cut-down 90-day version. Fail instead,
// so the last good copy stays published until the next run.
if (data.calendar.source !== "contributions") {
  console.error("The contribution calendar didn't load; keeping the previous copy.");
  process.exit(1);
}

await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify({ savedAt: Date.now(), data }) + "\n");
console.log(`Saved ${out}: ${data.publicRepos} repos, ${data.calendar.total} contributions, last push ${data.lastPushAt}`);
