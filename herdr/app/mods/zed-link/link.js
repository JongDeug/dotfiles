// Cmd-click a file path in a terminal: open it in Zed at its line (file.ts:42:7), then go to Zed's AeroSpace workspace.
// Remote or unresolved paths pass to the app's usual opener. Zed CLI lookup as tabs-num/zed.js (the app's PATH can be bare).

import { exec } from "herdr";

const CLIS = ["zed", "/Applications/Zed.app/Contents/MacOS/cli"];
const AEROSPACE = "/opt/homebrew/bin/aerospace";

export async function handleLink({ link, source }) {
  if (!link.path || source?.machine) return "pass";
  const target = link.line ? `${link.path}:${link.line}${link.column ? `:${link.column}` : ""}` : link.path;
  for (const cli of CLIS) {
    const r = await exec(cli, [target]).catch(() => null);
    if (r?.code !== 0) continue;
    // aerospace.toml sends Zed to its own workspace; a first Zed window can take a moment.
    for (let i = 0; i < 10; i++) {
      const w = await exec(AEROSPACE, ["list-windows", "--monitor", "all", "--app-bundle-id", "dev.zed.Zed", "--format", "%{workspace}"]).catch(() => null);
      if (w?.code !== 0) break;
      const ws = w.stdout.trim().split("\n")[0];
      if (ws) { await exec(AEROSPACE, ["workspace", ws]).catch(() => {}); break; }
      await exec("/bin/sleep", ["0.3"]).catch(() => {});
    }
    return "handled";
  }
  return "pass";
}
