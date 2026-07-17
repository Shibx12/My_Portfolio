import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runQuantAnalysis } from "../quant-analysis.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputPath = resolve(__dirname, "../data/quant-analysis.json");

const analysis = await runQuantAnalysis({
  onProgress: ({ completed, total, symbol, error }) => {
    const suffix = error ? ` failed: ${error.message || error}` : "";
    console.log(`[${completed}/${total}] ${symbol}${suffix}`);
  },
});

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(analysis, null, 2)}\n`, "utf8");

console.log(`Wrote ${outputPath}`);
console.log(`Rows: ${analysis.rows.length}`);
console.log(`Observations: ${analysis.summary.observations}`);
