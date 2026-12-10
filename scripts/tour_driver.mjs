/*
 * Guided-tour screenshot driver for the defence story document.
 * Drives a headless Chrome over the DevTools protocol and walks the app
 * exactly the way a brand-new family would, saving one PNG per step into
 * docs/tour_shots/. Run the dev server first, then:
 *
 *   node scripts/tour_driver.mjs
 */
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve("docs/tour_shots");
fs.mkdirSync(OUT, { recursive: true });

const list = await (await fetch("http://127.0.0.1:9222/json")).json();
const page = list.find((t) => t.type === "page");
if (!page) throw new Error("no chrome page target");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));

let id = 0;
const pending = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) {
    const { resolve, reject } = pending.get(d.id);
  pending.delete(d.id);
    d.error ? reject(new Error(d.error.message)) : resolve(d.result);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ev(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval error");
  return r.result.value;
}
async function shot(name, full = false) {
  await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full });
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full });
  fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.data, "base64"));
  console.log(name, "OK");
}

await send("Emulation.setDeviceMetricsOverride", { width: 1360, height: 860, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:5173/" });
await sleep(3500);

const NAV = (label) => ev(`(() => { const b = [...document.querySelectorAll('nav button')].find(x => x.textContent.trim() === '${label}'); if (b) b.click(); return !!b; })()`);
const CLICK = (t) => ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === ${JSON.stringify(t)}); if (b) { b.click(); return 'ok'; } return 'missing'; })()`);
const SETV = "const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; const tset = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; const fire = el => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };";

// T00 login screen
await shot("T00_login", true);

// T01 register form filled
await ev(`(() => { const b = [...document.querySelectorAll('a,button')].find(x => /register your own household/i.test(x.textContent)); b.click(); return 1; })()`);
await sleep(800);
await ev(`(() => { ${SETV} const ins = [...document.querySelectorAll('input')].filter(i => ['text', 'password'].includes(i.type)); const vals = ['Nurtashev family', 'Askar Nurtashev', 'askar@nurtashev.kz', 'nurt2026x', 'nurt2026x']; const targets = ins.slice(-5); targets.forEach((el, k) => { set.call(el, vals[k]); fire(el); }); return targets.length; })()`);
await sleep(1000);
await shot("T01_register", true);

// register
await CLICK("Register family");
await sleep(1800);

// T02 empty dashboard of the new family
await shot("T02_new_dashboard", true);

// T03 admin: categories and accounts
await NAV("Admin panel"); await sleep(900);
await ev(`(() => { ${SETV} function add(name, type, btnText) { const btn = [...document.querySelectorAll('button')].find(x => x.textContent.trim().toLowerCase().includes(btnText)); if (!btn) return 'no ' + btnText; const card = btn.closest('.card') || btn.closest('section') || btn.parentElement.parentElement.parentElement; const inp = card.querySelector('input'); if (!inp) return 'no input in ' + btnText; set.call(inp, name); fire(inp); const sel = card.querySelector('select'); if (sel && type) { const o = [...sel.options].find(op => op.value === type || new RegExp(type, 'i').test(op.textContent)); if (o) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } } btn.click(); return 'ok ' + name; } return [add('Salary', 'income', 'add category'), add('Groceries', 'expense', 'add category'), add('Utilities', 'expense', 'add category'), add('Transport', 'expense', 'add category'), add('Cash wallet', 'cash', 'add account'), add('Kaspi Gold', 'card', 'add account')].join(' | '); })()`).then(r => console.log("cats:", r));
await sleep(1200);
await shot("T03_admin_setup", true);

// T04 budgets
await NAV("Budgets"); await sleep(900);
await ev(`(() => { ${SETV} const row = [...document.querySelectorAll('tr')].find(r => /Groceries/.test(r.textContent)); if (!row) return 'no row'; const inp = row.querySelector('input[type=number]'); set.call(inp, '40000'); fire(inp); return 1; })()`);
await sleep(800);
await shot("T04_budget_set", false);

// T05 income form
await NAV("Transactions"); await sleep(900);
await CLICK("Add transaction"); await sleep(800);
await ev(`(() => { [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Income').click(); return 1; })()`);
await sleep(400);
await ev(`(() => { ${SETV} const num = [...document.querySelectorAll('input[type=number]')].pop(); set.call(num, '350000'); fire(num); const sels = [...document.querySelectorAll('select')]; const cat = sels.filter(s => [...s.options].some(o => o.textContent === 'Salary')).pop(); cat.value = [...cat.options].find(o => o.textContent === 'Salary').value; cat.dispatchEvent(new Event('change', { bubbles: true })); const acc = sels.filter(s => [...s.options].some(o => /Kaspi Gold/.test(o.textContent))).pop(); acc.value = [...acc.options].find(o => /Kaspi Gold/.test(o.textContent)).value; acc.dispatchEvent(new Event('change', { bubbles: true })); const ds = [...document.querySelectorAll('input[type=date]')]; const d = ds[ds.length - 1]; set.call(d, '2026-12-01'); fire(d); const desc = [...document.querySelectorAll('input')].find(i => i.placeholder && /description/i.test(i.placeholder)); if (desc) { set.call(desc, 'Monthly salary'); fire(desc); } return 1; })()`);
await sleep(700);
await shot("T05_income_form", false);
await CLICK("Save"); await sleep(1000);

// T06 overspend chip
await CLICK("Add transaction"); await sleep(800);
await ev(`(() => { ${SETV} const num = [...document.querySelectorAll('input[type=number]')].pop(); set.call(num, '45000'); fire(num); const sels = [...document.querySelectorAll('select')]; const cat = sels.filter(s => [...s.options].some(o => o.textContent === 'Groceries')).pop(); cat.value = [...cat.options].find(o => o.textContent === 'Groceries').value; cat.dispatchEvent(new Event('change', { bubbles: true })); const ds = [...document.querySelectorAll('input[type=date]')]; const d = ds[ds.length - 1]; set.call(d, '2026-12-05'); fire(d); const desc = [...document.querySelectorAll('input')].find(i => i.placeholder && /description/i.test(i.placeholder)); if (desc) { set.call(desc, 'Weekly shopping at Magnum'); fire(desc); } [...document.querySelectorAll('input[type=number]')].pop().scrollIntoView({ block: 'center' }); return 1; })()`);
await sleep(900);
await shot("T06_overspend", false);
await CLICK("Save"); await sleep(1000);

// T07 one line with hint
await ev(`(() => { ${SETV} const ta = [...document.querySelectorAll('textarea')][0]; tset.call(ta, '09.12 12500 Magnum groceries cash'); ta.dispatchEvent(new Event('input', { bubbles: true })); ta.scrollIntoView({ block: 'center' }); return 1; })()`);
await sleep(1400);
await shot("T07_oneline_hint", false);
await CLICK("Save the lines"); await sleep(1000);

// T08 import preview
await CLICK("Import from bank"); await sleep(900);
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /kaspi/i.test(x.textContent)); if (b) b.click(); return !!b; })()`);
await sleep(1600);
await shot("T08_import_preview", false);
const commit = await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /accept and save/i.test(x.textContent) && x.offsetParent); if (b) { b.click(); return b.textContent.trim(); } return 'no commit btn'; })()`);
console.log("commit:", commit);
await sleep(1400);
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Close' || x.getAttribute('aria-label') === 'close'); if (b) b.click(); return 1; })()`);
await sleep(800);

// T09 reports, T10 dashboard with data
await NAV("Reports"); await sleep(1100);
await shot("T09_reports", true);
await NAV("Dashboard"); await sleep(1100);
await shot("T10_dashboard_filled", true);

// T11 members: invite code card, then the spouse joins by code (the real cloud-mode flow)
await NAV("Admin panel"); await sleep(900);
await shot("T11_members", false);
const code = await ev(`(() => { const any = [...document.querySelectorAll('div,p,span,strong')].map(d => d.textContent.trim()).find(t => /^[A-Z][A-Z0-9]{4}$/.test(t)); return any || 'no code'; })()`);
console.log("invite code:", code);
// sign out Askar
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /Askar Nurtashev/.test(x.textContent)); if (b) b.click(); return 1; })()`);
await sleep(1400);
// open register panel, Join with a code, fill Saule
await ev(`(() => { const b = [...document.querySelectorAll('a,button')].find(x => /register your own household/i.test(x.textContent)); if (b) b.click(); return !!b; })()`);
await sleep(700);
await CLICK("Join with a code"); await sleep(700);
await ev(`(() => { ${SETV} const ins = [...document.querySelectorAll('input')].filter(i => ['text', 'password'].includes(i.type)); const targets = ins.slice(-5); const vals = ['${code}', 'Saule Nurtasheva', 'saule@nurtashev.kz', 'nurt2026x', 'nurt2026x']; targets.forEach((el, k) => { set.call(el, vals[k]); fire(el); }); return targets.length; })()`);
await sleep(1400);
await shot("T11b_join_form", true);
const joinBtn = await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /join/i.test(x.textContent) && !/with a code/i.test(x.textContent) && !x.disabled); if (b) { b.click(); return b.textContent.trim(); } const all = [...document.querySelectorAll('button')].map(x => x.textContent.trim()).filter(t => /join/i.test(t)); return 'disabled:' + all.join(','); })()`);
console.log("join btn:", joinBtn);
await sleep(5000);
await shot("T11c_after_join", false);
// back to the owner for the remaining admin shots
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /Saule Nurtasheva/.test(x.textContent)); if (b) b.click(); return 1; })()`);
await sleep(1400);
await ev(`(() => { const h = [...document.querySelectorAll('.household-name')].find(x => /Nurtashev/.test(x.textContent)); const card = h ? h.closest('.household') : null; if (card) { const a = [...card.querySelectorAll('.account-btn')].find(x => /Askar/.test(x.textContent)); if (a) a.click(); } return 1; })()`);
await sleep(1600);
await NAV("Admin panel"); await sleep(900);

// T12 activity, T13 my password
await ev(`(() => { const h = [...document.querySelectorAll('h3')].find(x => /Member activity/i.test(x.textContent)); if (h) h.scrollIntoView({ block: 'start' }); return 1; })()`);
await sleep(700);
await shot("T12_activity", false);
await ev(`(() => { const h = [...document.querySelectorAll('h3')].find(x => /My password/i.test(x.textContent)); if (h) h.scrollIntoView({ block: 'center' }); return 1; })()`);
await sleep(700);
await shot("T13_password", false);

// T14 search
await ev(`(() => { ${SETV} const inp = [...document.querySelectorAll('input')].find(i => (i.placeholder||'').toLowerCase().includes('search transactions')); set.call(inp, 'Groceries'); fire(inp); window.scrollTo(0, 0); return 1; })()`);
await sleep(1400);
await shot("T14_search", false);
await ev(`(() => { ${SETV} const inp = [...document.querySelectorAll('input')].find(i => (i.placeholder||'').toLowerCase().includes('search transactions')); set.call(inp, ''); fire(inp); return 1; })()`);

// T15 RU, T16 KK
await CLICK("Русский"); await sleep(1000);
await ev(`(() => { document.querySelectorAll('nav button')[0].click(); return 1; })()`);
await sleep(1100);
await shot("T15_ru", true);
await CLICK("Қазақша"); await sleep(1000);
await shot("T16_kk", true);
await CLICK("English"); await sleep(800);

// T17 sign out -> household list with labels
await ev(`(() => { const b = [...document.querySelectorAll('header button, button')].find(x => /Askar Nurtashev/.test(x.textContent)); b.click(); return 1; })()`);
await sleep(1300);
await shot("T17_households", false);

// T18 cloud sign-in from the login screen
await ev(`(() => { ${SETV} const em = [...document.querySelectorAll('input')].find(i => (i.closest('label')?.textContent || i.getAttribute('aria-label') || i.placeholder || '').toLowerCase().includes('email')); const pw = [...document.querySelectorAll('input')].find(i => (i.closest('label')?.textContent || i.getAttribute('aria-label') || i.placeholder || '').toLowerCase().includes('password')); set.call(em, 'aigerim@family.kz'); fire(em); set.call(pw, 'family2026'); fire(pw); return 1; })()`);
await sleep(600);
await CLICK("Sign in and read the cloud");
await sleep(6000);
await NAV("Admin panel"); await sleep(1000);
await shot("T18_cloud_live", false);

// T19 forgot password screen
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /Askar|Aigerim|Saule/.test(x.textContent)); if (b) b.click(); return 1; })()`);
await sleep(1300);
await CLICK("I forgot my password"); await sleep(800);
await shot("T19_forgot", false);

ws.close();
console.log("tour done");
