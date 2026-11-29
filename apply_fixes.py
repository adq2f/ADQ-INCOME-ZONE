#!/usr/bin/env python3
"""ADQ bot fix patcher.
Usage:  python3 apply_fixes.py [project_folder]      (default: current folder)
shop.js, number_panel.js, i18n.js ke in-place fix kore. Agey .bak backup rakhe.
"""
import re, sys, shutil, os

d = sys.argv[1] if len(sys.argv) > 1 else "."

I18N_NEW = r'''  let blockedUntil = 0;
  let backoff = 0;
  let active = 0;
  let lastStart = 0;
  const waiters = [];
  const MAX_CONC = 2, GAP_MS = 250, MAX_QUEUE = 30;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function acquire() {
    if (active < MAX_CONC) active++;
    else {
      if (waiters.length >= MAX_QUEUE) return false;
      await new Promise((r) => waiters.push(r)); // slot handed over
    }
    const w = lastStart + GAP_MS - Date.now();
    lastStart = Math.max(Date.now(), lastStart + GAP_MS);
    if (w > 0) await sleep(w);
    return true;
  }
  function release() {
    const n = waiters.shift();
    if (n) n(); else active--;
  }

  /* ---------------- machine translation ---------------- */
  let lastErr = "";
  async function mt(text, sl, tl) {
    if (Date.now() < blockedUntil) return null;
    if (!(await acquire())) return null;
    try {
      if (Date.now() < blockedUntil) return null;
      const tries = [];
      if (GT_KEY) {
        tries.push(async () => {
          const r = await axios.post("https://translation.googleapis.com/language/translate/v2",
            { q: text, source: sl, target: tl, format: "text" }, { params: { key: GT_KEY }, timeout: 10000 });
          return r.data?.data?.translations?.[0]?.translatedText || null;
        });
      } else {
        for (const host of ["translate.googleapis.com", "translate.google.com"]) {
          tries.push(async () => {
            const r = await axios.get(`https://${host}/translate_a/single`, {
              params: { client: "gtx", sl, tl, dt: "t", q: text }, timeout: 10000,
              headers: { "User-Agent": "Mozilla/5.0" },
            });
            const parts = r.data?.[0];
            return Array.isArray(parts) ? parts.map((p) => p?.[0] || "").join("") : null;
          });
        }
        tries.push(async () => {
          const r = await axios.get("https://api.mymemory.translated.net/get", { params: { q: text, langpair: `${sl}|${tl}` }, timeout: 10000 });
          const t = r.data?.responseData?.translatedText;
          return t && !/MYMEMORY WARNING|QUERY LENGTH/i.test(t) ? t : null;
        });
      }
      let limited = false;
      for (const fn of tries) {
        try {
          const out = await fn();
          if (out && out.trim()) { lastErr = ""; backoff = 0; return out; }
        } catch (e) {
          lastErr = `${e.response?.status || ""} ${e.message}`.trim();
          if (e.response?.status === 429) { limited = true; break; }
        }
      }
      if (limited) {
        backoff = Math.min(Math.max(backoff * 2, 30000), 600000);
        blockedUntil = Date.now() + backoff;
        console.error(`i18n mt rate-limited, ${Math.round(backoff / 1000)}s বিশ্রাম`);
      } else {
        blockedUntil = Date.now() + 15000;
        console.error("i18n mt failed:", lastErr);
      }
      return null;
    } finally {
      release();
    }
  }
  async function diag() {
    blockedUntil = 0; backoff = 0;
    const en = await mt("আপনার ব্যালেন্স", "bn", "en");
    const hi = await mt("আপনার ব্যালেন্স", "bn", "hi");
    return { en, hi, lastErr, officialKey: !!GT_KEY };
  }
'''

def rd(name):
    p = os.path.join(d, name)
    with open(p, encoding="utf-8") as f:
        return p, f.read()

def wr(p, s):
    shutil.copyfile(p, p + ".bak")
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(s)

def sub1(pat, repl, s, label, flags=0, optional=False):
    s2, n = re.subn(pat, repl, s, flags=flags)
    if n != 1:
        if optional and n == 0:
            print(f"  - skip (nai): {label}")
            return s
        sys.exit(f"❌ {label}: {n}ti match paoa gese (1ti howar kotha). File ta ki ager moto-i ache?")
    print(f"  ✓ {label}")
    return s2

# ---- shop.js ----
p, s = rd("shop.js")
print("shop.js")
if "rows.push([aBack]);" not in s:
    sys.exit("❌ shop.js: 'rows.push([aBack]);' paoa jay nai")
s = s.replace("rows.push([aBack]);", "rows.push(aBack);", 1)
print("  ✓ catList (Items menu)")
s = sub1(r"\[aBack\],(\s*)\];", r"aBack,\1];", s, "setScreen (Shop Settings menu)")
wr(p, s)

# ---- number_panel.js ----
p, s = rd("number_panel.js")
print("number_panel.js")
anchor = 'if (!rangeId) return show(ctx, "❌ রেঞ্জ পাওয়া যায়নি, আবার চেষ্টা করুন।", [backP]);'
if s.count(anchor) != 1:
    sys.exit("❌ number_panel.js: allocate() er anchor line paoa jay nai")
s = s.replace(anchor,
    "const want = Number((await getUser(ctx.from.id))?.customNumCount) || cfg[`cnt${P.key.slice(1)}`] || 2;\n      " + anchor, 1)
print("  ✓ allocate(): want define kora hoyeche")
s = sub1(r"\n[ \t]*const want = Number\(gu\.customNumCount\) \|\| cfg\[`cnt\$\{P\.key\.slice\(1\)\}`\] \|\| 2;(?=\n[ \t]*return showServiceList)",
         "", s, "_get handler er unused 'want' bad", optional=True)
wr(p, s)

# ---- i18n.js ----
p, s = rd("i18n.js")
print("i18n.js")
s = sub1(r"  let blockedUntil = 0;.*?return \{ en, hi, lastErr, officialKey: !!GT_KEY \};\n  \}\n",
         lambda m: I18N_NEW, s, "mt() queue + 429 backoff", flags=re.S)
wr(p, s)

print("\n✅ Sob fix hoye geche. Ager file gulo *.bak naame ache.")
