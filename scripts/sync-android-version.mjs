import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = String(pkg.version || "1.0.0").replace(/^v/i, "");
const [maj = "1", min = "0", pat = "0"] = version.split(".");
const versionCode = Number(maj) * 10000 + Number(min) * 100 + Number(pat);

const gradlePath = path.join(root, "android", "app", "build.gradle");
let gradle = fs.readFileSync(gradlePath, "utf8");
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${version}"`);
fs.writeFileSync(gradlePath, gradle, "utf8");

console.log(`Synced Android versionName="${version}", versionCode=${versionCode}`);
