// Install the account-scoped callback for ordinary rewarded videos only.
// Keep interstitial handling untouched. Works on a clean install or the older 1.4 s patch.
import { existsSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";

const root = realpathSync(fileURLToPath(new URL("../",import.meta.url)));
const dir = resolve(root,"node_modules/@capacitor-community/admob/android/src/main/java/com/getcapacitor/community/admob/rewarded");
if (!existsSync(dir)) throw new Error("Install the Android AdMob dependency before preparing rewards.");
const executor = resolve(dir,"AdRewardExecutor.java");
const callback = resolve(dir,"ApexRewardCallback.java");
for (const file of [dir,executor,callback]) {
  if (existsSync(file) && !realpathSync(file).startsWith(root+sep)) throw new Error("Expected project-local AdMob files.");
}
const source = readFileSync(executor,"utf8");
const original = /RewardedAdShowCallback callback = new RewardedAdShowCallback\(\s*call,/g;
const replacement = "ApexRewardCallback callback = new ApexRewardCallback(\n                    contextSupplier.get(), call,";
const updated = source.replace(original,replacement);
if ((updated.match(/ApexRewardCallback callback = new ApexRewardCallback\(\s*contextSupplier.get\(\), call,/g)??[]).length!==1 ||
    !updated.includes("ad.show(activitySupplier.get(), callback)")) {
  throw new Error("Unrecognized Android AdMob executor. Review reward callback compatibility.");
}
const java = readFileSync(new URL("./ApexRewardCallback.java",import.meta.url),"utf8");
if (!existsSync(callback) || readFileSync(callback,"utf8")!==java) writeFileSync(callback,java);
if (source!==updated) writeFileSync(executor,updated);
console.log("Android 60-second reward confirmation bridge ready.");
