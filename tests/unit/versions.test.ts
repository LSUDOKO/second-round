import { expect, test } from "bun:test";

const read = (path: string) => Bun.file(new URL(`../../${path}`, import.meta.url)).text();

test("CI uses the Bun version that package.json pins", async () => {
  const pinned = JSON.parse(await read("package.json")).packageManager.replace("bun@", "");
  const inCi = [...(await read(".github/workflows/ci.yml")).matchAll(/bun-version: (\S+)/g)];
  expect([...new Set(inCi.map((m) => m[1]))]).toEqual([pinned]);
});
