import { ifTakenBack } from "../comet/taken-back";
import { run } from "./run";

const at = (name: string) => Bun.file(new URL(`../../data/comet/${name}`, import.meta.url));
const show = (units: bigint) =>
  (Number(units) / 1e7).toLocaleString("en", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Prints the calculated scenario of the README. It reads data/comet and changes nothing. */
run("bun run taken-back", 0, async () => {
  const payments = await at("payments.json").json();
  const { assets } = ifTakenBack(await at("entitlements.csv").text(), payments);
  console.log("CALCULATED, this has not happened: the payer takes back every uncollected balance,");
  console.log("and makes the table after that.");
  for (const { code, deposit, catchUp, missed, others } of assets) {
    console.log(`
${code}: ${show(catchUp)} of catch-up. An example deposit of ${show(deposit)} gives
  ${missed.people} people whose balance was taken back   with the rule ${show(missed.withRule)}   without ${show(missed.without)}
  ${others.people} other people                          with the rule ${show(others.withRule)}   without ${show(others.without)}`);
  }
});
