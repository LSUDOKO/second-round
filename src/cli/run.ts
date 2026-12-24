import { explain } from "../lib/errors";
import { TableError } from "../lib/file";
import { isExpected } from "../lib/monitoring";
import { report } from "./report";

/** Strangers write tables and objections, and control characters could make a terminal lie. */
export const plain = (text: string) => text.replace(/\p{C}/gu, " ");

/** Runs a command. It exits with 1 if the command returns false or the person can fix the error. */
export async function run(
  usage: string,
  count: number | number[] | "any",
  command: (args: string[]) => Promise<unknown>,
): Promise<void> {
  const args = process.argv.slice(2);
  if (count !== "any" && ![count].flat().includes(args.length)) {
    console.error(`Usage: ${usage}`);
    process.exit(2);
  }
  try {
    if ((await command(args)) === false) process.exitCode = 1;
  } catch (failure) {
    const missing = (failure as { code?: string; path?: string }) ?? {};
    const error =
      missing.code === "ENOENT"
        ? new TableError(`There is no file at "${missing.path ?? ""}".`)
        : explain(failure);
    if (!isExpected(error)) {
      await report(error);
      throw error;
    }
    console.error(plain((error as Error).message));
    process.exitCode = 1;
  }
}
