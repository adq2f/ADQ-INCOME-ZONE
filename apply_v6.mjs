// apply_v6.mjs — patches.txt পড়ে shop.js / number_panel.js / bot.js / binancepay.js নিজে প্যাচ করে।
// `npm start`-এর আগে চলে (Render-এ প্রতি ডিপ্লয়ে)। একবার প্যাচ হলে marker দেখে আর ছোঁয় না।
// কোনো anchor না মিললে ওই ফাইল অপরিবর্তিত থাকে — বট আগের মতোই চালু হয় (কখনো ক্র্যাশ করায় না)।
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MARK = "/* __ADQ_V6_PATCHED__ */";

function parse(src) {
  const files = [];
  let cur = null, item = null, mode = "";
  for (const line of src.replace(/\r\n/g, "\n").split("\n")) {
    let m;
    if ((m = line.match(/^@@FILE (.+)$/))) { cur = { file: m[1].trim(), items: [] }; files.push(cur); item = null; mode = ""; continue; }
    if ((m = line.match(/^@@([RX]) (.+)$/)) && !mode) {
      const [name, cnt] = m[2].split(" | ");
      item = { kind: m[1], name: name.trim(), count: Number(cnt) || 1, a: [], b: [] };
      cur.items.push(item); continue;
    }
    if (line === "<<<" && !mode) { mode = "a"; continue; }
    if (line === "===" && mode === "a") { mode = "b"; continue; }
    if (line === ">>>" && mode === "b") { mode = ""; continue; }
    if (mode) item[mode].push(line);
  }
  return files;
}

const patches = parse(fs.readFileSync(path.join(DIR, "patches.txt"), "utf8"));
let done = 0, skipped = 0, failed = 0;

for (const f of patches) {
  const fp = path.join(DIR, f.file);
  if (!fs.existsSync(fp)) { console.error(`[patch] ❌ ${f.file} নেই`); failed++; continue; }
  let t = fs.readFileSync(fp, "utf8");
  if (t.includes(MARK)) { skipped++; continue; }
  const errs = [];
  for (const it of f.items) {
    const A = it.a.join("\n"), B = it.b.join("\n");
    if (it.kind === "R") {
      const c = t.split(A).length - 1;
      if (c !== it.count) { errs.push(`${it.name} (পেয়েছি ${c}, দরকার ${it.count})`); continue; }
      t = t.split(A).join(B);
    } else {
      const m = new RegExp(A, "s").exec(t);
      if (!m) { errs.push(it.name); continue; }
      t = t.slice(0, m.index) + B + t.slice(m.index + m[0].length);
    }
  }
  if (errs.length) { console.error(`[patch] ❌ ${f.file} অপরিবর্তিত। মেলেনি → ${errs.join("; ")}`); failed++; continue; }
  fs.writeFileSync(fp, MARK + "\n" + t, "utf8");
  console.log(`[patch] ✅ ${f.file}`);
  done++;
}
console.log(`[patch] সম্পন্ন: ${done} প্যাচ, ${skipped} আগেই প্যাচ করা, ${failed} ব্যর্থ`);
