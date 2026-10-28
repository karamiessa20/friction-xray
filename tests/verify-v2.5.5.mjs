import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
const root = process.cwd();
const file = join(root, "src/app/login/layout.tsx");
const template = join(root, "templates/v2.5.5-login-layout.tsx");
if (!existsSync(file) || !existsSync(template)) throw Error("Missing login layout or template");
const code = readFileSync(file, "utf8");
const ref = readFileSync(template, "utf8");
const checks = [
  ["template installed", code.replace(/\r\n/g,"\n") === ref.replace(/\r\n/g,"\n")],
  ["redirect to home", code.includes('window.location.replace("/")')],
  ["AUTH event", code.includes('event !== "SIGNED_IN"')],
  ["load-time session check", code.includes("supabase.auth.getSession()")],
  ["no getUser network gate", !code.includes("supabase.auth.getUser()")],
  ["only when session token exists", code.includes("session?.access_token")],
  ["no redirect on SIGNED_OUT", !code.includes('"SIGNED_OUT"')],
  ["unsubscribe and cleanup", code.includes("subscription.unsubscribe()") && code.includes("window.clearInterval(interval)")],
  ["separate async auth callback", code.includes("window.setTimeout")],
  ["no timer-based delayed success claim", !code.includes("setTimeout(() => window.location.replace")],
];
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
  if (!ok) process.exitCode = 1;
}
if (!process.exitCode) console.log(`All ${checks.length} v2.5.5 static checks passed.`);
