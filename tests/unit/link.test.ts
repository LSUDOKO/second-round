import { expect, test } from "bun:test";
import saved from "../../deployments/testnet.json";
import { SITE_URL } from "../../src/lib/endpoints";
import { fromLink } from "../../web/claim/link";

const here = "localhost:4180";
const { contract } = saved;

test("a contract address or a link to this site gives the contract", () => {
  expect(fromLink(` ${contract} `, here)).toEqual({ contract });
  expect(fromLink(`${SITE_URL}/claim/?contract=${contract}`, here)).toEqual({ contract });
  expect(fromLink(`http://${here}/repayment/?contract=${contract}&x=1`, here)).toEqual({
    contract,
  });
  expect(fromLink(`${new URL(SITE_URL).host}/claim/?contract=${contract}`, here)).toEqual({
    contract,
  });
});

test("a link to anywhere else is refused, however much it looks like ours", () => {
  const { host } = new URL(SITE_URL);
  for (const fake of [
    `https://${host}.example.com/claim/?contract=${contract}`,
    `https://example.com/${host}/claim/?contract=${contract}`,
    `https://${host}@example.com/claim/?contract=${contract}`,
    `https://example.com/claim/?contract=${contract}#${SITE_URL}`,
    `example.com?contract=${contract}`,
  ]) {
    expect(fromLink(fake, here)).toEqual({
      problem: expect.stringContaining("example.com, which is not this site"),
    });
  }
  expect(fromLink(`${SITE_URL}/claim/`, here)).toEqual({
    problem: "This link names no repayment.",
  });
  expect(fromLink("http://", here)).toEqual({ problem: expect.stringContaining("neither") });
});
