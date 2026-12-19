import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const CONFIG = {
  compassUrl: "https://compasseconomiccalendar.github.io/calendar.json",
  corporateUrl: "https://api.api-ninjas.com/v1/companyevents?limit=100&sort=asc",
};

const dataDirectory = resolve(process.env.GITHUB_WORKSPACE || process.cwd(), "data", "timeline");

async function fetchJson(url, headers = {}) {
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json", ...headers },
    signal: AbortSignal.timeout(60_000),
  });

  if (response.status !== 200) throw new Error(`HTTP ${response.status}`);

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Invalid JSON response");
  }

  if (data === null || typeof data !== "object" || data.error) {
    throw new Error("Invalid API response");
  }

  return data;
}

async function saveJson(fileName, data) {
  const path = resolve(dataDirectory, fileName);
  const temporaryPath = `${path}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(temporaryPath, path);
}

async function fetchCompass() {
  const data = await fetchJson(CONFIG.compassUrl);
  if (!Array.isArray(data.events) || data.events.length === 0) {
    throw new Error("Invalid or empty Compass calendar");
  }
  return data;
}

async function fetchCorporateEvents() {
  const apiKey = process.env.API_NINJAS_KEY?.trim();
  if (!apiKey) throw new Error("Missing API_NINJAS_KEY");

  const data = await fetchJson(CONFIG.corporateUrl, { "X-Api-Key": apiKey });
  if (!Array.isArray(data)) throw new Error("Invalid corporate events response");
  if (data.length === 100) {
    console.warn("Result limit reached. More events may exist.");
  }
  return data;
}

async function updateTimeline() {
  const jobs = [
    { file: "macroeconomic.json", fetch: fetchCompass },
    { file: "corporate-events.json", fetch: fetchCorporateEvents },
  ];
  const errors = [];

  for (const job of jobs) {
    try {
      const data = await job.fetch();
      await saveJson(job.file, data);
      console.log(`SUCCESS: ${job.file}`);
    } catch (error) {
      const message = `${job.file}: ${error instanceof Error ? error.message : String(error)}`;
      errors.push(message);
      console.error(`FAILED: ${message}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Timeline update completed with errors:\n${errors.join("\n")}`);
  }

  console.log("Timeline updated successfully.");
}

updateTimeline().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
