# DIMUWA PREMIUM TOOL SERVICE — Shop Bot (Single-File) උපදෙස්

වෙනම WhatsApp Shop Bot එකක්. Customers ලට WhatsApp chat එක ඇතුළෙම බටන් ඔබලා products බලලා order කරන්න පුළුවන්.

⚠️ මේ bot එක තාම **live test කරලා නැහැ** — pair කරලා test කරන්න ඕන.
⚠️ **Menu විදිහ (2026-12-06 update):** WhatsApp buttons phone එකේ පේන්නේ නැති නිසා (WhatsApp Web එකේ "This message couldn't load" කියලා වැටුණා) දැන් හැම menu එකම **plain numbered TEXT** විදිහට යනවා — customer අංකය type කරලා එවනවා (උදා: `1` = සිංහල). Logo image එක welcome එකේ එහෙමම එනවා. Buttons ඕන නම් `CONFIG.USE_BUTTONS = true` කරන්න (default: `false`).
⚠️ **Poll debug (2026-12-06 update 8):** Poll එක phone එකෙත් PC එකෙත් පෙනුණේ නැති නිසා දැන් panel console එකේ **[POLL] log lines** පේනවා — poll එක යවනකොට `[POLL] sending to ...`, හරි නම් `[POLL] ✅ sent ... id=...`, fail නම් `[POLL] ❌ send FAILED: <error>` කියලා පේනවා. Bot එක start වෙනකොට `🤖 SHOP BOT BUILD: poll-debug-2026-12-06` කියලා log එකක් එනවා — ඒක පේන්නේ නැත්තම් panel එකේ තාම **පරණ index.js එකයි** run වෙන්නේ (අලුත් zip එක දාලා restart කරන්න). **`.polltest`** කියලා owner command එකක් දැම්මා — ඔයාගේ number එකෙන් (self-chat එකේ හරි ඕන private chat එකක හරි) `.polltest` type කළාම bare "Test Poll" එකක් යවලා, හරි නම් "✅ Poll test sent!" කියලයි, fail නම් error එකයි chat එකේම පේනවා. Poll එක එතන පේනවා නම් menu polls ත් වැඩ කරන්න ඕන; `.polltest` එකේ poll එකත් පේන්නේ නැත්තම් console එකේ `[POLLTEST]` log එක බලන්න.
⚠️ **Poll menu (2026-12-06 update 7 — Dimuth හොයාගත්තු විසඳුම #1):** Buttons/lists phone එකේ පෙනුණේ නැති නිසා (list එක PC/Web එකේ විතරයි පෙනුණේ) දැන් tappable bonus එක **WhatsApp Poll** එකක් — Poll එක Official API නැතුව **phone (Android/iOS) + PC දෙකේම** tap කරන්න පුළුවන්. හැම menu එකකම **මුලින්ම numbered TEXT menu එක යනවා** (හැම phone එකකම පේනවා — TEXT FIRST), ඊට පස්සේ Poll එකත් යනවා (options 12ට අඩු menu වලට විතරයි — WhatsApp poll limit එක). Customer poll option එක **tap කළාම** ඒ vote එක decrypt කරලා අදාළ menu එක run වෙනවා (අංකය type කළා වගේමයි). Poll එක වැඩ කරන්නේ නැත්තම් `index.js` එකේ `CONFIG.USE_POLLS = false` කරන්න — එතකොට text menu එක විතරයි යන්නේ (විසඳුම #2). පරණ Options list එක දැන් default එකෙන් OFF (`CONFIG.USE_LISTS = false` — code එක එහෙමම තියෙනවා, ඕන නම් true කරන්න පුළුවන්; polls on නම් list එක යන්නේ නැහැ). විසඳුම #3 (viewOnceMessageV2 ඇතුළේ single_select) පාවිච්චි කළේ නැහැ — Dimuth ගේ ranking එකේ Poll එක තමයි හොඳම විසඳුම විදිහට තේරුවේ. **Products (21) / All (49)** වගේ ලොකු list එකපාර numbered TEXT විදිහටම යනවා (next/page නැහැ, poll එකකුත් නැහැ).
⚠️ **Word navigation (2026-12-06 update 2):** අංක දන්නේ නැති customers ලට **නම හරි වචනය හරි type කරලත්** යන්න පුළුවන් — උදා: `සිංහල` / `english`, `order` / `ගන්න` / `report`, `products` / `boost` / `track`, product නම (`netflix`, `gemini`, `tik tok`), item නම, `paid` / `ගෙව්වා`, `ආපහු` / `back`, `menu`. තේරෙන්නේ නැති දෙයක් එව්වොත් bot එක නිශ්ශබ්ද වෙන්නේ නැතුව ඉන්න menu එකම ආපහු එවනවා. "netflix price කීයද?" වගේ ප්‍රශ්න වලට කලින් වගේම උත්තර දෙනවා.
⚠️ **Pause + අලුත් design + sharp logo (2026-12-06 update 4, update 6 එකේ menu option එකකුත් දැම්මා):** (1) **Bot එක chat එකක තාවකාලිකව නවත්තන්න පුළුවන්** — ඔයා phone එකෙන් customer කෙනෙක්ට manual reply කළාම ඒ chat එකේ bot එක **පැය 3කට auto pause** වෙනවා (නිශ්ශබ්දවම); customer `off`/`stop` එව්වත් pause වෙනවා (notice එකක් යනවා); **දැන් menu වලත් අංකයක් එක්ක "⏸️ Bot off කරන්න" option එක තියෙනවා** (intent menu එකේ 3, main menu එකේ අන්තිම එක, item/order/payment menu වලත්) — අංකය type කළත්, Poll එකෙන් tap කළත්, `off` type කළත් pause වෙනවා; `start` එව්වම ආපහු පටන් ගන්නවා, නැත්තම් පැය 3කින් auto start වෙනවා. යට "⏸️ Bot එක තාවකාලිකව නවත්තන්න" බලන්න. (2) Bot messages වලට **අලුත් premium design** එකක් දැම්මා (✨ headers, ━━━ dividers, organized sections, යටින් website link + business name footer එක). (3) Logo එක **1024px sharp** version එකකට මාරු කළා (කලින් 512px බොඳ වෙලා තිබ්බේ).

## Upload කරන්න ඕන files (3යි විතරයි)

1. `index.js` — bot එකේ ඔක්කොම මේකේ තියෙනවා (catalog, logo, posters 69ම, payment details, stock template)
2. `package.json` — dependencies
3. `index.html` — අලුත් Dashboard page එක (orders / reports / status බලන්න)

> `data.json` කියන file එක **upload කරන්න ඕන නැහැ** — bot එක පළවෙනි පාර run වෙනකොට panel එකේ auto හැදෙනවා (orders / reports / sold / stock save වෙන්නේ ඒකේ). `session/` folder එකත් pair කළාම auto හැදෙනවා.

## Numbers

- **Bot number:** 0740325746 විතරයි (customers chat කරන්නේ මේකටමයි, pair කරන්නේත් මේ number එකෙන්මයි) — 0788472941 එකට bot එක දාන්නේ නැහැ
- **Order notifications:** 0740325746 එකටම (ඔයාගේ "Message yourself" self-chat එකට එනවා — bot එකයි owner එකයි එකම number එක නිසා)
- Number එක වෙනස් කරන්න ඕන වුණොත්: `index.js` උඩම `CONFIG.BOT_NUMBER` එක වෙනස් කරන්න

## Run කරන විදිහ

1. Files 2 panel එකට upload කරන්න.
2. Terminal එකේ: `npm install`
3. `npm start`
4. **Pair කරන්න (විදි 3ක්):**
   - **Dashboard එකෙන්ම (ලේසිම):** Bot එක start කරලා dashboard එක open කරන්න → **📱 Pair Bot** card එකේ number එක (0740325746) දාලා **"🔑 Pair Code ගන්න"** ඔබන්න → එන code එක WhatsApp එකේ **Linked Devices → Link with phone number instead** එකෙන් දාන්න. QR එකත් dashboard එකේම පේනවා — scan කරලත් pair කරන්න පුළුවන්. (යට "Dashboard එකෙන් Pair කරන විදිහ" බලන්න)
   - Terminal එකේ QR එකක් එනවා → 0740325746 WhatsApp එකෙන් **Linked Devices → Link a device** → QR scan කරන්න.
   - Pairing code ඕන නම්: `PAIR_NUMBER=94740325746 npm start` → code එක WhatsApp එකේ "Link with phone number instead" එකෙන් දාන්න.
5. "✅ DIMUWA PREMIUM TOOL SERVICE connected" ආවම හරි.

## CONFIG තියෙන්නේ කොහෙද? (index.js උඩම)

- `CONFIG.PAYMENT_DETAILS` — මුදල් ගෙවන විස්තර (දාලා ඉවරයි)
- `CONFIG.DASHBOARD_PASSWORD` — ⚠️ dashboard password එක "CHANGE_ME" එකෙන් **වෙනස් කරන්න**
- `CONFIG.AI_API_KEY` — optional (AI chat + voice සඳහා; නැත්තම් keyword answers විතරයි)
- `CONFIG.TEAM_NUMBERS` — notifications යන තව numbers (ඕන නම්)
- `CONFIG.IGNORED_NUMBERS` — 🚫 bot එක වැඩ නොකරන numbers (personal / family numbers මෙතන දාන්න, උදා: `['9477xxxxxxx']`)
- `CONFIG.PAUSE_HOURS` — ⏸️ bot එක chat එකක තාවකාලිකව pause වෙන පැය ගණන (default: 3)

## 🚫 Bot එක වැඩ නොකරන numbers (personal / family)

ඔයාගේ personal සහ පවුලේ අයගේ chats වලට bot එක reply කරන්නේ නැති වෙන්න ඕන නම්, ඒ numbers off කරන්න පුළුවන්. විදි දෙකක් තියෙනවා:

1. **Code එකෙන්:** `CONFIG.IGNORED_NUMBERS` එකට number එක දාන්න (94xxxxxxxxx format එකෙන්). Bot එක restart කළාම වැඩ.
2. **WhatsApp එකෙන්ම (code වෙනස් නොකර):** ඔයාගේම phone එකේ "Message yourself" self-chat එකේ මේ commands type කරන්න:
   - `.off 0771234567` — ඒ number එකට bot එක OFF (කිසිම reply එකක් යන්නේ නැහැ)
   - `.on 0771234567` — ආපහු ON කරන්න
   - `.offlist` — OFF කරපු numbers list එක බලන්න

> Number එක 07xxxxxxxx විදිහටත්, 94xxxxxxxxx විදිහටත් දෙන්න පුළුවන්. `.off` කරපු numbers `data.json` එකේ save වෙනවා (bot එක restart කළත් තියෙනවා).
> ⚠️ ඔයාගේ owner number එක (0740325746) off කරන්න බැහැ — ඒකට හැමවෙලේම වැඩ කරනවා.
> Group chats වලටත් bot එක කවදාවත් reply කරන්නේ නැහැ — private chats වලට විතරයි.

## ⏸️ Bot එක තාවකාලිකව නවත්තන්න (Pause — පැය 3)

සාමාන්‍ය chat එකක් යන අතරේ bot menus සැරෙන් සැරේ එන එක නවත්තන්න, bot එක **chat එක ගානේ තාවකාලිකව pause** කරන්න පුළුවන්. Pause වෙලා තියෙන chat එකක bot එක කිසිම message එකක් යවන්නේ නැහැ (menus, reminders මුකුත් නැහැ). Order එකක් මැදදි pause වුණොත් ඒ විස්තර නැති වෙන්නේ නැහැ — ආපහු start කළාම එතනින්ම ඉදිරියට යනවා.

**Pause වෙන විදි 3ක්:**
1. **ඔයා manual reply කළාම (auto):** ඔයා phone එකෙන් customer කෙනෙක්ට සාමාන්‍ය reply එකක් type කළාම, ඒ chat එකේ bot එක **පැය 3කට auto pause** වෙනවා — කිසිම notice එකක් යන්නේ නැහැ (නිශ්ශබ්දයි). Bot එකම යවපු messages වලට pause වෙන්නේ නැහැ.
2. **Customer `off` එව්වම හරි menu එකෙන් තේරුවම:** customer `off` / `stop` / `bot off` / `ඕෆ්` කියලා එව්වොත්, **නැත්තම් menu එකේ "⏸️ Bot off කරන්න" අංකය type කළොත්** (intent menu එකේ **3**, main menu එකේ අන්තිම අංකය **10**, item/order/payment menu වල අන්තිම අංකය) **හරි Poll එකෙන් "Bot off කරන්න" tap කළොත්**, bot එක එක පාරක් notice එකක් යවනවා: *"⏸️ Bot එක තාවකාලිකව නවත්තලා තියෙනවා. ආයේ ඕන නම් start කියලා එවන්න. නැත්තම් පැය 3කින් auto පටන් ගන්නවා."* ඊට පස්සේ නිශ්ශබ්දයි.
3. **ඔයාගේ command එකෙන්:** self-chat එකේ `.pause 0771234567` — ඒ number එකේ chat එක pause කරන්න. `.resume 0771234567` — ආපහු start කරන්න.

**ආපහු start වෙන විදි:**
- Customer `start` (හරි `පටන්`) කියලා එව්වම **එවලේම** ආපහු පටන් ගන්නවා (welcome/menu එක එනවා)
- නැත්තම් **පැය 3කින් auto** start වෙනවා (`CONFIG.PAUSE_HOURS` එකෙන් පැය ගණන වෙනස් කරන්න පුළුවන්)

> Pause කරපු chats `data.json` එකේ save වෙනවා — bot එක restart කළත් pause එක තියෙනවා (පැය 3 ඉවර වෙනකම්).
> මේක `.off` (permanent off) එකෙන් වෙනස් — pause එක තාවකාලිකයි, `.off` එක `.on` කරනකම්ම off.
> `.status` command එකෙන් දැන් pause වෙලා තියෙන chats ගණනත් පේනවා.
- `EMBEDDED_STOCK` — auto-delivery keys දාන්නේ මෙතන (item නම → keys list එක)
- Price එකක් වෙනස් කරන්න: `CATALOG` එකේ ඒ item එකේ `price` එක වෙනස් කරන්න

## Customers ලා පාවිච්චි කරන විදිහ

```
hi / menu → භාෂාව [සිංහල | English]
  → [අලුත් Order එකක් දාන්න] → Products | All | Boost | Premium | Tools → item → Order → Total + payment details → Paid → screenshot
  → [Order එකක ප්‍රශ්නයක් Report කරන්න] → ප්‍රශ්නය type කළාම ඔයාගේ private number එකට එනවා
```

**Smart entry (පළවෙනි message එක අනුව — 2026-12-06):**
- `hi` / `hello` / `හායි` / `ආයුබෝවන්` වගේ greeting එකක් එව්වොත් → සාමාන්‍ය flow එක (භාෂාව → අලුත් order ද / report ද → shop)
- Product නමක්ම එව්වොත් (උදා: `netflix`, `canva`, `gemini pro`) → ඒ product එකේ poster එකයි items ටිකයි (price + delivery + warranty) කෙලින්ම එනවා. භාෂාව Sinhala default වෙනවා — `menu` type කරලා භාෂාව මාරු කරන්න පුළුවන්
- වෙන ඕනම වචනයක් එව්වොත් → කෙලින්ම භාෂා දෙකෙන්ම තේරීම එනවා: `1. අලුත් Order එකක් දාන්න / Place a new order` · `2. පැමිණිල්ලක් (ප්‍රශ්නයක්) Report කරන්න / Report a problem` — තේරුවාට පස්සේ භාෂාව අහලා shop එකට / report එකට යනවා

- Website එකෙන් එන "ORDER:" messages වලට කෙලින්ම ස්තූතියි + payment details යනවා.
- හැම order එකකටම ID එකක් තියෙනවා (උදා: `DMW-1001`) — Track Order එකෙන් status බලන්න පුළුවන්.
- ඔයාගේ commands: bot එක ඔයාගේම number එකේ (0740325746) නිසා, commands දාන්නේ ඔයාගේම phone එකෙන් **"Message yourself" self-chat එකේ** type කරලා: `.ping` `.status` `.orders` `.paid DMW-xxxx` `.processing DMW-xxxx` `.delivered DMW-xxxx` `.sold <item නම>` `.off <number>` `.on <number>` `.offlist` `.pause <number>` `.resume <number>` (customer chat එකක command එකක් type කළොත් වැඩ කරන්නේ නැහැ — customer ට පේන්නේ නැති වෙන්න)
- ⚠️ **Website එක:** bot එක දැන් 0740325746 එකේ නිසා, website එකේ order button එකත් **0740325746** එකටම යන්න ඕන (`orderWa` setting එක 0740325746 කරන්න — website HTML එකේ වෙනම වෙනස් කරන්න ඕන දෙයක්)
- ⚠️ මේක ඔයාගේ personal number එක නිසා, පවුලේ අයගේ / personal chats වලට bot එක reply නොකරන්න ඒ numbers `.off` කරන්න (යට බලන්න)
## 🖥️ Dashboard (index.html — අලුත් එක)

- **Open කරන්න:** browser එකේ `http://<server IP>:3000` ගිහින්, password එක දාන්න (`CONFIG.DASHBOARD_PASSWORD` — ⚠️ "CHANGE_ME" එකෙන් වෙනස් කරන්න).
- **බලන්න පුළුවන් දේවල්:**
  - Bot status එක (Connected ද නැද්ද), bot number එක, pair වෙලා නැත්තම් QR එක / pairing code එක dashboard එකේම පේනවා — **pairing code එක dashboard එකෙන්ම ගන්නත් පුළුවන්** (යට බලන්න)
  - **Orders ඔක්කොම** — Order ID, **Date & Time**, customer number + නම, items + prices, details, Total, payment proof එක (screenshot එක owner WhatsApp එකට forward වෙනවා), status එක, Paid/Delivered dates
  - Order status එක dashboard එකෙන්ම වෙනස් කරන්න පුළුවන් (Paid / Processing / Delivered බටන් — customer ටත් notification යනවා)
  - Status / date / search එකෙන් orders filter කරන්න පුළුවන්
  - **Problem Reports** — date, customer, ප්‍රශ්නය
  - **Ignored numbers** — dashboard එකෙන්ම add/remove කරන්න පුළුවන් (`.off` / `.on` වගේමයි)
  - **Stock** — item එකකට keys කීයක් ඉතුරුද කියලා බලන්න
- Dashboard එක තත්පර 15කට වරක් auto-refresh වෙනවා.
- ⚠️ **සටහන:** Dashboard එක සම්පූර්ණයෙන්ම වැඩ කරන්නේ bot එක panel එකේ run වෙලා තියෙනකොට විතරයි (orders data server එකෙන් load වෙනවා). `index.html` file එක විතරක් open කළොත් design එකයි logo එකයි පේනවා, ඒත් orders/data පේන්නේ නැහැ — ඒක සාමාන්‍යයි.

## 🔐 Dashboard එකෙන් Pair කරන විදිහ

Bot එක pair වෙලා නැත්තම්, terminal එකට යන්නේ නැතුව dashboard එකෙන්ම pair කරන්න පුළුවන්:

1. Panel එකේ bot එක start කරන්න (`npm start`) — **මුලින්ම මේක කරන්න**, නැත්තම් code එක ගන්න බැහැ.
2. Dashboard එක open කරලා password එක දාන්න.
3. **📱 Pair Bot** card එකේ bot number එක බලන්න (0740325746 කියලා දාලා තියෙනවා — වෙනස් කරන්න ඕන නම් edit කරන්න පුළුවන්).
4. **"🔑 Pair Code ගන්න"** බටන් එක ඔබන්න → ලොකු අකුරෙන් pairing code එක එනවා. **"📋 Copy Code"** එකෙන් copy කරගන්නත් පුළුවන්.
5. Phone එකේ WhatsApp → **Settings → Linked Devices → Link a device → Link with phone number instead** → code එක දාන්න.
6. Pair වුණාම dashboard එකේ කොළ පාටින් **"✅ Bot Connected: 0740325746"** කියලා පේනවා (තත්පර 15කින් auto-refresh වෙනවා).

> Pairing method එක පරණ DIMUWA MINI BOT එකේ එකමයි (Baileys 7.0.0-rc14, `Browsers.ubuntu("Chrome")` web browser, QR event එක ආවාට පස්සේ code එක request කරන විදිහ) — Android browser එක පාවිච්චි කරන්නේ නැහැ.
> Code එක විනාඩි කීපයකින් expire වෙනවා — එහෙම වුණොත් ආපහු **"Pair Code ගන්න"** ඔබලා අලුත් code එකක් ගන්න.
> QR එකෙන් pair කරන්න ඕන නම් ඒකත් Pair Bot card එකේම පහළ පේනවා — WhatsApp එකෙන් scan කරන්න.
> ⚠️ Bot එක already pair වෙලා තියෙනවා නම් code එකක් එන්නේ නැහැ — ආපහු pair කරන්න ඕන නම් `session` folder එක delete කරලා bot එක restart කරන්න.

### 🔄 "Logged out" වුණොත් ආයේ pair කරන විදිහ (session delete)

Bot එක log out වෙලා තියෙනවා නම් (console එකේ `❌ Logged out. Delete the "session" folder and pair again.` කියලා පේනවා නම්) Railway එකේ file browser එකක් නැති නිසා session folder එකට යන්න බැහැ — ඒක dashboard එකෙන්ම කරන්න පුළුවන්:

1. Dashboard එක open කරලා password එක දාන්න.
2. **📱 Pair Bot** card එකේ පහළ තියෙන රතු බටන් එක **"🗑️ Session Delete කරලා Re-pair කරන්න"** ඔබන්න → confirm එකේ OK දෙන්න.
3. Session එක delete වෙලා bot එක auto restart වෙනවා (Railway එකේ) — විනාඩියක් විතර ඉන්න.
4. Dashboard එක refresh කරලා **"🔑 Pair Code ගන්න"** ඔබලා අලුත් code එකෙන් ආයේ pair කරන්න.

> ⚠️ Session එක delete කළාම පරණ pairing එක විතරයි නැති වෙන්නේ — orders / data.json එක නැති වෙන්නේ නැහැ. Railway එකේ redeploy කළොත් session එක reset වෙන්න පුළුවන්, ඒ වෙලාවටත් මේ බටන් එකෙන්ම ආයේ pair කරන්න පුළුවන්.

## 🚂 Railway එකේ Host කරන විදිහ (live link එකෙන් dashboard එක)

1. **Files upload කරන්න:** Railway project එකට files 3ම දාන්න — `index.js`, `package.json`, `index.html`.
2. **Start command:** `node index.js` (package.json එකේ `"start": "node index.js"` තියෙනවා — Railway ඒක auto ගන්නවා; ඕන නම් Settings එකෙන් Start Command එක විදිහටත් දාන්න පුළුවන්).
3. **Live link එක ගන්න:** Railway → ඔයාගේ service එක → **Settings → Networking → Generate Domain** ඔබන්න. එතකොට `xxx.up.railway.app` වගේ live link එකක් හම්බෙනවා — **dashboard එක open වෙන්නේ ඒ link එකෙන්**. Password එක: `CHANGE_ME` (index.js එකේ `CONFIG.DASHBOARD_PASSWORD` එකෙන් ඔයාගේ එකකට වෙනස් කරන්න).
4. **Pair කරන්න:** Live link එකෙන් dashboard එක open කරලා **📱 Pair Bot** card එකෙන් **"🔑 Pair Code ගන්න"** ඔබන්න → code එක 0740325746 WhatsApp එකේ **Linked Devices → Link with phone number instead** එකෙන් දාන්න (QR එක scan කරලත් පුළුවන්). Dashboard එකෙන්ම orders, reports ඔක්කොම බලන්න පුළුවන්.
   > ⚠️ **සටහන:** Railway එකේ filesystem එක redeploy කළාම reset වෙන්න පුළුවන් — එතකොට `session/` එකයි `data.json` එකයි (orders) නැති වෙලා ආපහු pair කරන්න වෙයි. Railway එකේ **Volume** එකක් attach කරන්න පුළුවන් නම් session එකයි data.json එකයි ඒකේ තියාගන්න එක හොඳයි.

## Test checklist (pair කළාම)

- [ ] වෙන phone එකකින් `hi` එවලා භාෂාව තෝරන්න එනවද බලන්න
- [ ] Logo image එක welcome එකත් එක්ක එනවද බලන්න
- [ ] Products → Gemini Pro පළවෙනියට, item එකක් එබුවම poster + price පේනවද බලන්න
- [ ] Order එකක් දාලා payment details එනවද, 0740325746 ට notification එනවද බලන්න
- [ ] Report flow එක test කරන්න (ප්‍රශ්නය private number එකට එනවද)
- [ ] "netflix price" type කරලා උත්තරේ එනවද බලන්න
- [ ] `.ping` සහ dashboard එක (port 3000) වැඩද බලන්න — order එකක් දාලා dashboard එකේ date එකත් එක්ක order එක පේනවද, status බටන් වැඩද බලන්න
- [ ] Menu ටික numbered TEXT විදිහට පේනවද බලන්න — වෙන phone එකකින් `hi` කියලා එවලා, `1` (සිංහල) → `1` (අලුත් order) විදිහට අංක වලින්ම order එකක් දාලා බලන්න. `.ping` එක ඔයාගේ phone එකේ ඕනම private chat එකක type කළාම reply එක එන්න ඕන
- [ ] **Word navigation test කරන්න** — අංක නැතුව වචන වලින්ම: `සිංහල` → `order` → `netflix` → item නම → `ගන්න` → නම/විස්තර → `ගෙව්වා` විදිහට order එකක් දාලා බලන්න. `ආපහු`, `menu`, `boost`, `track` වචනත් වැඩද බලන්න. වැරදි වචනයක් එව්වම menu එක ආපහු එනවද බලන්න
- [ ] **Smart entry test කරන්න** (අලුත් chat එකකින් / session එක ඉවර වුණාට පස්සේ):
  - `hi` එව්වම භාෂාව තෝරන්න එනවද බලන්න
  - පළවෙනි message එක විදිහට `netflix` එව්වම Netflix poster එකයි items ටිකයි (price + delivery + warranty) කෙලින්ම එනවද, item අංකය එවලා `ගන්න` කියලා order කරන්න පුළුවන්ද බලන්න
  - නිකම් වචනයක් (උදා: `xyz`) එව්වම භාෂා දෙකෙන්ම "අලුත් Order එකක් දාන්න / පැමිණිල්ලක් Report කරන්න" තේරීම එනවද, `1` තේරුවාම භාෂාව අහලා shop එකට යනවද, `2` තේරුවාම භාෂාව අහලා report එකට යනවද බලන්න
- [ ] `.off <ඔයාගේ අනිත් number එක>` කරලා ඒ number එකෙන් message එකක් එවලා bot එක නිශ්ශබ්දද බලන්න, ඊට පස්සේ `.on` කරන්න
- [ ] **`.polltest` test කරන්න (update 8)** — ඔයාගේ number එකෙන් `.polltest` type කරලා "Test Poll" එක පේනවද බලන්න; panel console එකේ `🤖 SHOP BOT BUILD: poll-debug-2026-12-06` log එකයි `[POLL] ✅ sent` lines තියෙනවද බලන්න (build log එක නැත්තම් අලුත් zip එක panel එකට ගිහින් නැහැ / restart වෙලා නැහැ)
- [ ] **Poll menu test කරන්න (TEXT first, POLL second — update 7)** — වෙන phone එකකින් `hi` එවලා, **මුලින්ම numbered TEXT menu එක** (1. සිංහල / 2. English) එනවද බලන්න — phone එකේ ඒක අනිවාර්යයෙන්ම පේන්න ඕන. ඊට පස්සේ **Poll එකක්** ("👉 ඔබේ තේරීම tap කරන්න") **phone එකේ** එනවද බලන්න — poll option එකක් **tap කරලා** bot එක ඊළඟ menu එක එවනවද බලන්න (tap එක වැඩ නැත්තම් text එකේ අංකය `1` type කරලා යන්න පුළුවන්ද බලන්න). Intent menu එකේ poll එකෙන් **Bot off කරන්න** tap කරලා pause වෙනවදත් බලන්න. Products (21) list එක එකපාර numbered TEXT විදිහටම එන්න ඕන (next/page නැහැ, poll එකකුත් නැහැ). Poll එක phone එකේ වැඩ කරන්නේම නැත්තම් `CONFIG.USE_POLLS = false` කරන්න — එතකොට text menu එක විතරයි යන්නේ
- [ ] **Pause test කරන්න:**
  - වෙන phone එකකින් `off` එවලා pause notice එක එනවද, ඊට පස්සේ message එව්වත් bot එක නිශ්ශබ්දද බලන්න. `start` එව්වම ආපහු menu එක එනවද බලන්න
  - Menu එකෙන්ම off කරලා බලන්න: intent menu එකේ **3** (Bot off කරන්න) හරි main menu එකේ **10** හරි type කරලා pause notice එක එනවද බලන්න; Poll එක පේනවා නම් එතනින් "Bot off කරන්න" tap කරලත් බලන්න
  - ඔයාගේ phone එකෙන් (0740325746) test chat එකට සාමාන්‍ය reply එකක් type කරලා, ඊට පස්සේ අනිත් phone එකෙන් message එවලා bot එක නිශ්ශබ්දද බලන්න (manual takeover pause). `start` එව්වම ආපහු වැඩද බලන්න
  - `.pause <test number එක>` / `.resume <test number එක>` commands වැඩද බලන්න
- [ ] **අලුත් design + logo බලන්න** — welcome එකේ ✨ header, ━━━ dividers, footer එක (website + business name) පේනවද, logo එක දැන් sharp ද (බොඳ නැද්ද) බලන්න. Item detail එකේයි order summary එකේයි design එක බලන්න
- [ ] **Logo + welcome එකම message එකේද බලන්න** — අලුත් chat එකකින් `hi` එව්වම logo image එකයි welcome/language text එකයි **එකම message එකක** (image එක යට caption එකක් විදිහට) එන්න ඕන — logo එක වෙනමයි text එක වෙනමයි එන්න බැහැ. Poll එක ඊට පස්සේ වෙනම එන එක හරි
