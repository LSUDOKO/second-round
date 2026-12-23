import { explain, UserError } from "../lib/errors";
import { toJson } from "../lib/file";
import { runStory, type Step } from "../lib/story";
import { report } from "./report";

const SAVED = new URL("../../deployments/testnet.json", import.meta.url);
const TABLE = new URL("../../deployments/testnet-table.json", import.meta.url);
const WASM = new URL("../../deployments/second_round.wasm", import.meta.url);

const lines: string[] = [];
const say = ({ text, chapter, link }: Step) => {
  const line = chapter ? `\n${text}` : `  ${text}${link ? `\n    ${link}` : ""}`;
  lines.push(line);
  console.log(line);
};

try {
  const published = await runStory(await Bun.file(WASM).bytes(), say);
  console.log(`\nDone. Every link above is a real testnet transaction made just now.`);
  // Maintainers save one run. `bun run verify` checks it, and it is replayed if testnet is down.
  if (process.argv.includes("--save")) {
    const { table, ...run } = published;
    const record = { date: new Date().toISOString(), ...run, lines };
    await Bun.write(SAVED, `${JSON.stringify(record, null, 2)}\n`);
    await Bun.write(TABLE, toJson(table));
  }
} catch (failure) {
  const error = explain(failure);
  if (!(error instanceof UserError)) {
    await report(error);
    throw error;
  }
  console.error(`\n${error.message}`);
  if (error.code !== "NetworkDown" && error.code !== "NetworkBusy") process.exit(1);
  const saved: { date: string; lines: string[] } = await Bun.file(SAVED).json();
  console.log(`\nREPLAY of a run saved on ${saved.date}. Nothing below is happening now.\n`);
  for (const line of saved.lines) console.log(line);
  process.exit(1);
}
