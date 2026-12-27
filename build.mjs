import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist/widget", { recursive: true });
const shared = { bundle: true, sourcemap: true, logLevel: "warning" };
await Promise.all([
  build({ ...shared, entryPoints: ["src/main/main.ts"], outfile: "dist/main.cjs", platform: "node", format: "cjs", target: "node22", external: ["electron"] }),
  build({ ...shared, entryPoints: ["src/main/preload.ts"], outfile: "dist/preload.cjs", platform: "node", format: "cjs", external: ["electron"] }),
  build({ ...shared, entryPoints: ["src/widget/widget.ts", "src/widget/recorder.ts"], outdir: "dist/widget", platform: "browser", format: "esm", target: "chrome140" }),
  cp("src/widget/index.html", "dist/widget/index.html"),
  cp("src/widget/widget.css", "dist/widget/widget.css"),
  cp("src/widget/prompter.css", "dist/widget/prompter.css"),
  cp("src/widget/gabarito.woff2", "dist/widget/gabarito.woff2"),
  // The icon in a Mac's menu bar.
  cp("assets/trayTemplate.png", "dist/trayTemplate.png"),
  cp("assets/trayTemplate@2x.png", "dist/trayTemplate@2x.png"),
]);
