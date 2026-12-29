/* Run from anywhere: Node 22+, optional UI/emulator dependencies installed (see docs). */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const cwd=fileURLToPath(new URL("../",import.meta.url));
const steps=[
  [process.platform==="win32"?"npm.cmd":"npm",["test"]],
  [process.execPath,["--test","test/notes.mjs","test/service-worker.mjs","test/regression.mjs"]],
  [process.execPath,["--test","test/rules.mjs"]],
  [process.execPath,["--test","test/browser.mjs"]],
  [process.execPath,["--test","test/browser-sync.mjs"]],
];
for(const[command,args]of steps){console.log(`\n=== ${command} ${args.join(" ")} ===\n`);const result=spawnSync(command,args,{cwd,stdio:"inherit",env:process.env,shell:process.platform==="win32"});if(result.status!==0)process.exit(result.status||1);}
console.log("\nALL ORIGINAL + NOTES + RULES + BROWSER + OFFLINE SUITES PASSED.\n");
