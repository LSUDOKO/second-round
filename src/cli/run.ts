import { TableError } from "../lib/file";

/** Runs a command. It exits with 1 if the command returns false or the person can fix the error. */
export async function run(
  usage: string,
  count: number | number[],
  command: (args: string[]) => Promise<unknown>,
): Promise<void> {
  const args = process.argv.slice(2);
  if (![count].flat().includes(args.length)) {
    console.error(`Usage: ${usage}`);
    process.exit(2);
  }
  try {
    if ((await command(args)) === false) process.exitCode = 1;
  } catch (error) {
    if (!(error instanceof TableError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
