import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { mergeHistory, workerURL } from "../assets/history.mjs";

const [oldFile, newFile, output] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, "utf8"));
async function fromWorker(previous) {
  const response = await fetch(workerURL, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("Worker unavailable");
  const data = await response.json();
  if (Date.parse(data.updatedAt) <= Date.parse(previous.updatedAt) ||
      Date.now() - Date.parse(data.updatedAt) > 45 * 60000 || data.daily.length !== 30 ||
      Date.parse(data.daily.at(-1).date) - Date.parse(data.daily[0].date) !== 29 * 86400000)
    throw new Error("Worker stale or incomplete");
  return data;
}
const previous = read(oldFile);
const incoming = newFile === "--worker" ? await fromWorker(previous) : read(newFile);
if (incoming.refreshDelayed) throw new Error("Not archiving stale upstream data");
const archive = mergeHistory(previous, incoming);
writeFileSync(output + ".tmp", JSON.stringify(archive, null, 2) + "\n");
renameSync(output + ".tmp", output);
console.log(archive.daily[0].date, archive.daily.at(-1).date, archive.daily.length,
  "UTC dates:", archive.pageviews, "views,", archive.visits, "visits");
