import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve("dist");

for (const name of ["contract", "contract.min"]) {
  const bytes = readFileSync(resolve(dist, `${name}.js`));
  const digest = createHash("sha256").update(bytes).digest("base64");
  writeFileSync(resolve(dist, `${name}.sha256`), `sha256-${digest}\n`, "utf8");
}
