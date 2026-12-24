import { build } from "esbuild";
import { Resvg } from "@resvg/resvg-js";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const metadata = JSON.parse(readFileSync("package.json", "utf8"));
const { name, version, description, author } = metadata;
const productName = metadata.build.productName;
rmSync("build/app", { recursive: true, force: true });
mkdirSync("build/app", { recursive: true });
writeFileSync(
  "build/app/package.json",
  JSON.stringify({
    name,
    productName,
    version,
    description,
    author,
    main: "main.cjs",
  }),
);
const packed = await build({
  absWorkingDir: process.cwd(),
  entryPoints: ["main.ts"],
  bundle: true,
  platform: "node",
  target: "node24",
  external: ["electron"],
  outfile: "build/app/main.cjs",
  metafile: true,
});
// The desktop bundle must never load the online API or its configuration.
for (const path of Object.keys(packed.metafile.inputs)) {
  if (
    path.startsWith("../api/") &&
    !/^\.\.\/api\/(reviews|review-matrix|review-queue|scheduling|course-data|course-plan)\.ts$/.test(
      path,
    )
  )
    throw Error("Dependência de servidor inesperada: " + path);
}
cpSync("../dist/desktop-web/browser", "build/app/web", { recursive: true });
cpSync(
  "../dist/desktop-web/3rdpartylicenses.txt",
  "build/app/3rdpartylicenses.txt",
);
cpSync("../node_modules/zod/LICENSE", "build/app/zod-LICENSE.txt");

// Windows ICO with a PNG entry at each native icon size.
const svg = readFileSync("../web/public/mark.svg");
const sizes = [16, 24, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
const images = sizes.map((size, i) => {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } })
    .render()
    .asPng();
  const p = 6 + 16 * i;
  header[p] = header[p + 1] = size % 256;
  header.writeUInt16LE(1, p + 4);
  header.writeUInt16LE(32, p + 6);
  header.writeUInt32LE(png.length, p + 8);
  header.writeUInt32LE(offset, p + 12);
  offset += png.length;
  return png;
});
writeFileSync("build/mark.ico", Buffer.concat([header, ...images]));
