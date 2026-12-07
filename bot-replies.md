# 🤖 DIMUWA Shop Bot — සියලුම Reply Messages

Bot එකෙන් යන හැම message එකක්ම මෙතන තියෙනවා (index.js එකෙන් ගත්තු exact wording එක).
`[නම]`, `[මිල]`, `[Total]`, `[Order ID]` වගේ තැන් වලට ඒ වෙලාවට හරි විස්තර auto වැටෙනවා.

- Translations (සිංහල + English): key 60ක් ගානේ භාෂා දෙකෙන්ම
- Hardcoded templates (welcome, order summary, tracking, owner notifications ආදිය): 25+
- **මුළු message templates: 85+**

හැම main message එකකම අන්තිමට මේ footer එක auto එකතු වෙනවා (message එකේ website link එක කලින් නැත්තම් විතරක්):

```
━━━━━━━━━━━━━━━
🌐 Website: https://dimuwatool.lovable.app
✨ *DIMUWA PREMIUM TOOL SERVICE*
```

ඩොලර් නිවේදනය (මිල තියෙන තැන්වල ⚠️ එක්ක යනවා):
- SI: විශේෂ නිවේදනයක්: මෙම මිල ඩොලර් අනුපාතය සමඟ වෙනස් විය හැක, එම නිසා විකුණුම්කරුගෙන් මිල හරියටම තහවුරු කරගන්න
- EN: Special Announcement: Prices may change with the dollar rate, so please confirm the exact price with the seller

---

## 1. Welcome + භාෂාව තෝරන්න (Logo එකත් එක්ක එකම message එකේ)

Logo image එකේ caption එක විදිහට යන්නේ:

```
✨ *DIMUWA PREMIUM TOOL SERVICE* ✨
👑 _Your Premium Tool Partner_
━━━━━━━━━━━━━━━
🙏 ආයුබෝවන්! / Welcome!
🌐 Website: https://dimuwatool.lovable.app
━━━━━━━━━━━━━━━
🌍 *භාෂාව තෝරන්න / Choose your language:*

1. සිංහල
2. English
👉 අංකය හරි වචනය හරි එවන්න (උදා: 1 හරි සිංහල හරි). / Type the number or word (e.g. 1 or English).
```

තේරුණේ නැති දෙයක් එව්වොත් (භාෂාව තෝරන තැන):
```
🤔 තේරුණේ නැහැ / Didn't understand. අංකය හරි වචනය හරි එවන්න / Type the number or word:
```

---

## 2. Entry Intent (නිකම් වචනයක් එව්වොත් — භාෂා දෙකෙන්ම)

Logo එකත් එක්ක එකම message එකේ:

```
✨ *DIMUWA PREMIUM TOOL SERVICE* ✨
👑 _Your Premium Tool Partner_
━━━━━━━━━━━━━━━
🙏 ආයුබෝවන්! / Welcome!
🌐 Website: https://dimuwatool.lovable.app
━━━━━━━━━━━━━━━
✨ *ඔබට අවශ්‍ය දේ තෝරන්න / What would you like to do?*

1. 🛍️ අලුත් Order එකක් දාන්න / Place a new order
2. 📨 පැමිණිල්ලක් (ප්‍රශ්නයක්) Report කරන්න / Report a problem
3. ⏸️ Bot off කරන්න / Turn off bot
━━━━━━━━━━━━━━━
👉 අංකය හරි වචනය හරි type කරලා එවන්න. උදා: *1* හරි *order* හරි
👉 Type the number or word. e.g. *1* or *order*
```

Product නමක්ම එව්වොත් (උදා: netflix) — poster එකයි items ටිකයි එක්ක මේ header එක:
```
✨ *DIMUWA PREMIUM TOOL SERVICE* ✨
━━━━━━━━━━━━━━━
🙏 ආයුබෝවන්! / Welcome!

🛍️ *[Product නම]*
අයිතමයක් තෝරන්න / Pick an item:
👉 අංකය හරි නම හරි type කරලා එවන්න. ඊට පස්සේ *ගන්න* කියලා order කරන්න.
👉 Type the item number or name, then type *order* to buy.
🌍 භාෂාව මාරු කරන්න *menu* type කරන්න / Type *menu* to change language.
🌐 Website: https://dimuwatool.lovable.app

1. [Item නම] — LKR [මිල] · 🚚 [Delivery] · 🛡️ [Warranty]
2. ...
```

---

## 3. Intent Menu (භාෂාව තේරුවාට පස්සේ)

**සිංහල:**
```
✨ *ඔබට අවශ්‍ය දේ තෝරන්න:*
━━━━━━━━━━━━━━━
1. අලුත් Order එකක් දාන්න
2. Order එකක ප්‍රශ්නයක් Report කරන්න
3. ⏸️ Bot off කරන්න
👉 අංකය හරි නම හරි type කරලා එවන්න. උදා: *1* හරි *Netflix* හරි
↩️ ආපහු *0* · 🏠 Menu *menu* · ⏸️ Bot නවත්තන්න *off*
```

**English:**
```
✨ *What would you like to do?*
━━━━━━━━━━━━━━━
1. Place a New Order
2. Report an Order Problem
3. ⏸️ Turn off bot
👉 Type the number or the name. e.g. *1* or *Netflix*
↩️ *0* = back · 🏠 *menu* = main menu · ⏸️ *off* = pause bot
```

---

## 4. Main Menu (Welcome එකත් එක්ක)

**සිංහල:**
```
✨ *DIMUWA PREMIUM TOOL SERVICE* ✨
👑 _Your Premium Tool Partner_
━━━━━━━━━━━━━━━
🙏 ආයුබෝවන්! සාදරයෙන් පිළිගන්නවා.
🛍️ Website එකේ වගේම මෙතනින් products බලලා order කරන්න පුළුවන්.
━━━━━━━━━━━━━━━
👉 අංකය හරි නම හරි type කරලා එවන්න (උදා: *1* හරි *Netflix* හරි):
━━━━━━━━━━━━━━━
1. Products
2. All
3. Boost
4. Premium
5. Tools
6. Search
7. Order එක බලන්න
8. Contact
9. Language: English
10. ⏸️ Bot off කරන්න
👉 අංකය හරි නම හරි type කරලා එවන්න. උදා: *1* හරි *Netflix* හරි
↩️ ආපහු *0* · 🏠 Menu *menu* · ⏸️ Bot නවත්තන්න *off*
```

**English:**
```
✨ *DIMUWA PREMIUM TOOL SERVICE* ✨
👑 _Your Premium Tool Partner_
━━━━━━━━━━━━━━━
🙏 Welcome! Browse and order right here, just like the website.
━━━━━━━━━━━━━━━
👉 Type the number or the name (e.g. *1* or *Netflix*):
━━━━━━━━━━━━━━━
1. Products
2. All
3. Boost
4. Premium
5. Tools
6. Search
7. Track Order
8. Contact
9. Language: සිංහල
10. ⏸️ Turn off bot
👉 Type the number or the name. e.g. *1* or *Netflix*
↩️ *0* = back · 🏠 *menu* = main menu · ⏸️ *off* = pause bot
```

---

## 5. Products List / All List

**Products (සිංහල):**
```
🛍️ *Products* — එකක් තෝරන්න:
━━━━━━━━━━━━━━━
1. [Product නම]
2. [Product නම]
... (products 21ම එකපාර)
👉 අංකය හරි නම හරි type කරලා එවන්න. උදා: *1* හරි *Netflix* හරි
↩️ ආපහු *0* · 🏠 Menu *menu* · ⏸️ Bot නවත්තන්න *off*
```
English: `🛍️ *Products* — pick one:` (ඉතිරි ටික English footer එක)

Category එකක් තේරුවොත් (Boost/Premium/Tools): `🛍️ *[Category]* — එකක් තෝරන්න:` / `🛍️ *[Category]* — pick one:`

**All (සිංහල):**
```
🛍️ *All Items* — එකක් තෝරන්න:
━━━━━━━━━━━━━━━
1. [Item නම] — LKR [මිල]
2. ...
... (items ඔක්කොම එකපාර)
👉 අංකය හරි නම හරි type කරලා එවන්න...
```
English: `🛍️ *All Items* — pick one:`

Sold out item එකක් නම් නම අගට ❌ වැටෙනවා. Sold out label එක: `❌ SOLD OUT (දැනට නැහැ)` / `❌ SOLD OUT`

---

## 6. Items List + Item Detail

**Items list:**
```
*[Product නම]*
අයිතමයක් තෝරන්න:
━━━━━━━━━━━━━━━
1. [Item නම] — LKR [මිල]
2. ...
👉 අංකය හරි නම හරි type කරලා එවන්න...
```
English: `*[Product නම]*\nPick an item:`

**Item detail (poster එකත් එක්ක):**
```
✨ *[Item නම]* ✨
━━━━━━━━━━━━━━━
💰 *මිල: LKR [මිල]*
🚚 *Delivery:* [Delivery කාලය]
🛡️ *Warranty:* [Warranty කාලය]
━━━━━━━━━━━━━━━
📝 *විස්තර:*
[Item එකේ සම්පූර්ණ විස්තරය]
━━━━━━━━━━━━━━━
⚠️ [ඩොලර් නිවේදනය]

1. Order කරන්න
2. ආපහු
3. Menu
4. ⏸️ Bot off කරන්න
👉 අංකය හරි නම හරි type කරලා එවන්න...
```
English: Price / Delivery / Warranty / Details, buttons: Order / Back / Menu / Turn off bot.
Sold out නම් Order button එක නැහැ, අගට `❌ SOLD OUT (දැනට නැහැ)` වැටෙනවා.


---

## 7. Boost Groups / Packages (Multi-select)

**Groups list:**
```
*[Product නම]* — group එකක් තෝරන්න:
━━━━━━━━━━━━━━━
1. [Group නම]
2. ...
```
English: `*[Product නම]* — pick a group:`

**Packages list:**
```
*[Group නම]*
Package තෝරන්න (අංකය හරි නම හරි එව්වම ✅ වෙනවා, ආයෙ එව්වම අයින් වෙනවා):
━━━━━━━━━━━━━━━
1. [Package නම] — LKR [මිල] ([Delivery])
2. ✅ [තෝරපු Package එක] — LKR [මිල]

💰 දැනට Total එක: LKR [Total]
Packages කීපයක් එකපාර තෝරන්නත් පුළුවන් (උදා: 1,3) — ඉවර වුණාම *done* type කරලා එවන්න.
👉 අංකය හරි නම හරි type කරලා එවන්න...
```
English: `Pick packages (send number or name = ✅ select, send again = remove):` + `💰 Total so far: LKR [Total]\nYou can also type multiple numbers (e.g. 1,3) — type *done* when finished.`

Package එකක්වත් තෝරලා නැතුව Done කළොත්:
- SI: `⚠️ තාම package එකක් තෝරලා නැහැ. එකක් තෝරන්න.`
- EN: `⚠️ No package selected yet. Pick one first.`

**Done කළාම (Confirm screen):**
```
තෝරාගත් ඒවා:
• [Package නම] — LKR [මිල]
• ...
💰 Total එක: LKR [Total]

⚠️ [ඩොලර් නිවේදනය]

1. Order කරන්න
2. ආපහු
3. Menu
4. ⏸️ Bot off කරන්න
```
English: `Selected:` + `💰 Total: LKR [Total]`

---

## 8. Order Flow — නම, විස්තර, Summary + Payment Details

නම අහනවා:
- SI: `👤 Order එක සඳහා ඔබේ *නම* එවන්න:`
- EN: `👤 Please send your *name* for the order:`

විස්තර අහනවා:
- SI: `📝 දැන් අවශ්‍ය *විස්තර* එවන්න (උදා: account link එක / username එක / email එක):`
- EN: `📝 Now send the needed *details* (e.g. account link / username / email):`

**Order Summary + Payment Details (සිංහල):**
```
🧾 *Order Summary*
━━━━━━━━━━━━━━━
🧾 ඔබේ Order ID එක: *[Order ID]* (status බලන්න මේ ID එක එවන්න)
👤 [Customer නම]
📦 *Items:*
• [Item නම] — LKR [මිල]
💰 *Total එක: LKR [Total]*
⚠️ [ඩොලර් නිවේදනය]
━━━━━━━━━━━━━━━
💳 *Payment Details / මුදල් ගෙවන විස්තර*

🟡 Ez Cash = 0740325746
(Ez Cash මුදල් බැරකරන විට වැඩියෙන් රු.20ක් ඇතුලත් කිරීමට මතක තබා ගන්න⚠️ එලෙස වැඩියෙන් 20ක් ඇතුලත් නොකරන ගෙවීම් භාරගනු නොලැබේ❗)

Bank =

🟠1.
Bank name = BOC Bank
Bank number = 8693414
Bank account name = H M S D SATHSARA
Bank branch = Padiyathalawa

🟠2.
Bank name = PEOPLES BANK
Bank number = 058200100095100
Bank Name = Wijethunghe Mudiyanselage Savidya Dimuth Sathsara
Bank Branch = Mahiyangana - 058

Binance

🔴 892611899 - Dimuth Sathsara

🔴 1251430395 - Savidya Dimuth

Thanks❗
━━━━━━━━━━━━━━━
උඩ තියෙන විස්තර වලට මුදල් ගෙවලා, ගෙව්වා නම් *paid* හරි *ගෙව්වා* හරි type කරලා එවන්න:

1. Paid / ගෙව්වා
2. Contact seller
3. Menu
4. ⏸️ Bot off කරන්න
```
English: `💰 *Total: LKR [Total]*` + `Please pay using the details above, then type *paid*:`

---

## 9. Paid — Screenshot අහනවා + Order ලැබුණා කියනවා

Paid කිව්වම:
- SI: `ස්තූතියි! Payment screenshot එක හෝ විස්තර (bank එක, ගෙවපු මුදල, reference එක) එවන්න:`
- EN: `Thank you! Please send the payment screenshot or details (bank, amount paid, reference):`

Screenshot/විස්තර එව්වම (සිංහල):
```
✅ *Order එක ලැබුණා! ස්තූතියි!*
━━━━━━━━━━━━━━━
📨 Order එකයි payment විස්තරයි seller ට යැව්වා.
💰 *Total එක: LKR [Total]*
⚠️ [ඩොලර් නිවේදනය]
📞 Seller ඉක්මනින් confirm කරයි.
🧾 ඔබේ Order ID එක: *[Order ID]* (status බලන්න මේ ID එක එවන්න)
```
English:
```
✅ *Order Received! Thank you!*
━━━━━━━━━━━━━━━
📨 Your order and payment details were sent to the seller.
💰 *Total: LKR [Total]*
⚠️ [Dollar notice]
📞 The seller will confirm shortly.
🧾 Your Order ID: *[Order ID]* (send this ID anytime to check status)
```
ඊට පස්සේ Main Menu එක ආපහු එනවා.

Auto-delivery (stock එකේ key තියෙනවා නම්, Paid කළාම):
- SI: `✅ ඔබේ Order *[Order ID]* එක ready!\n📦 [Item නම]\n🔑 [key/account එක]\n\nස්තූතියි!`
- EN: `✅ Your order *[Order ID]* is ready!\n📦 [Item නම]\n🔑 [key/account එක]\n\nThank you!`

---

## 10. Website Order (Website එකෙන් Order කළාම)

භාෂා දෙකෙන්ම එකම message එක:
```
🙏 *Order එක දැම්මට ස්තූතියි!* / *Thank you for your order!*
━━━━━━━━━━━━━━━
📦 [Order විස්තරය]
💰 *Total එක: LKR [Total]*
⚠️ [ඩොලර් නිවේදනය - SI]
⚠️ [Dollar notice - EN]
━━━━━━━━━━━━━━━
[Payment Details සම්පූර්ණයෙන්ම — 8 වෙනි section එකේ තියෙන එකමයි]
━━━━━━━━━━━━━━━
🧾 Order ID: *[Order ID]*
📸 මුදල් ගෙවලා payment screenshot එක මෙතනටම එවන්න. / After paying, please send the payment screenshot here.
```

---

## 11. Report (ප්‍රශ්නයක් Report කරන්න)

ප්‍රශ්නය අහනවා:
- SI: `ඔයාගේ ප්‍රශ්නය මොකක්ද? විස්තරේ type කරලා එවන්න. (Screenshot එකක් තියෙනවා නම් ඒකත් එවන්න)`
- EN: `What is your problem? Please type the details and send. (Send a screenshot too if you have one)`

Screenshot එක මුලින් එව්වොත්:
- SI: `Screenshot එක ලැබුණා. දැන් ප්‍රශ්නය විස්තරේ type කරලා එවන්න:`
- EN: `Screenshot received. Now please type the problem details:`

Report එක ලැබුණාම (සිංහල — ඔයාගේ exact වචන):
```
📨 *Report එක ලැබුණා*
━━━━━━━━━━━━━━━
ඔබගේ ගැටලුව වාර්තා කර ඇත. ඉවසීමෙන් ඉන්න, අපේ කණ්ඩායමේ අයෙක් ඉක්මනින් ඔබව සම්බන්ධ කරගනියි.

1. Menu
2. Contact seller
3. ⏸️ Bot off කරන්න
```
English:
```
📨 *Report Received*
━━━━━━━━━━━━━━━
Your problem has been reported. Please be patient, someone from our team will contact you soon.
```

---

## 12. Order Tracking (Status බලන්න)

ID එක අහනවා:
- SI: `ඔබේ Order ID එක එවන්න (උදා: DMW-1001):`
- EN: `Send your Order ID (e.g. DMW-1001):`

ID එක හම්බුණේ නැත්තම්:
- SI: `😔 ඒ Order ID එක හමු වුණේ නැහැ. ID එක හරියටම එවන්න, නැත්තම් *menu* එවන්න.`
- EN: `😔 That Order ID was not found. Send the exact ID, or send *menu*.`

Status එක (සිංහල):
```
🧾 *Order [Order ID]*
━━━━━━━━━━━━━━━
📦 *Items:*
• [Item නම] — LKR [මිල]
💰 *Total එක: LKR [Total]*
📌 Status: *[Status එක සිංහලෙන්]*
```
Status නම් සිංහලෙන්: Pending Payment = ගෙවීම බලාපොරොත්තුවෙන්, Paid = ගෙවා ඇත, Processing = සකසමින් පවතී, Delivered = ලබා දී ඇත.

Status මාරු වුණාම customer ට යන notification එක:
- SI: `📌 ඔබේ Order *[Order ID]* එකේ status එක: *[Status]*`
- EN: `📌 Your order *[Order ID]* status: *[Status]*`

---

## 13. Bot Off / Pause / Start

Customer `off` එව්වොත් හරි menu එකෙන් Bot off තේරුවොත් (සිංහල):
```
⏸️ *Bot එක තාවකාලිකව නවත්තලා*
━━━━━━━━━━━━━━━
Bot එක තාවකාලිකව නවත්තලා තියෙනවා. ආයේ ඕන නම් *start* කියලා එවන්න. නැත්තම් පැය 3කින් auto පටන් ගන්නවා.
```
English:
```
⏸️ *Bot Paused*
━━━━━━━━━━━━━━━
The bot is paused for now. Send *start* anytime to resume, or it will auto-resume in 3 hours.
```
භාෂාව තෝරලා නැත්තම් භාෂා දෙකෙන්ම යනවා.

Pause වෙලා තියෙද්දී: කිසිම reply එකක් යන්නේ නැහැ (නිශ්ශබ්දයි). `start` එව්වොත් ආපහු menu එක එනවා. ඔයා manual reply කළාමත් ඒ chat එක පැය 3කට නිශ්ශබ්දව pause වෙනවා (notice එකක් යන්නේ නැහැ).

Ignored numbers (family/personal, `.off` කරපු ඒවා): කිසිම reply එකක් යන්නේම නැහැ.

---

## 14. Search, Contact, ප්‍රශ්න වලට උත්තර, වැරදි තේරීම්

**Search:** `හොයන product එකේ නම එවන්න (උදා: netflix):` / `Send the product name to search (e.g. netflix):`
Results: `🔎 හමු වූ ඒවා — එකක් තෝරන්න:` / `🔎 Results — pick one:` (items list එක වගේමයි)
හම්බුණේ නැත්තම්: `😔 කිසිවක් හමු වුණේ නැහැ. වෙන නමක් උත්සාහ කරන්න, නැත්තම් *menu* එවන්න.` / `😔 Nothing found. Try another name, or send *menu*.`

**Contact (සිංහල):**
```
📞 *Contact / සම්බන්ධ වෙන්න*
━━━━━━━━━━━━━━━
📱 WhatsApp: 0740325746 / 0788472941
🌐 Website: https://dimuwatool.lovable.app
━━━━━━━━━━━━━━━
ප්‍රශ්නයක් තියෙනවා නම් මේ අංක වලට WhatsApp කරන්න.
🏠 *menu* එව්වොත් ආපහු menu එකට යනවා.
```
English: `📞 *Contact Us*` + `🏠 Send *menu* to go back to the main menu.`

**වැරදි තේරීමක්:** `⚠️ වැරදි තේරීමක්. ආපහු උත්සාහ කරන්න, නැත්තම් *menu* එවන්න.` / `⚠️ Invalid choice. Try again, or send *menu*.`

**තේරුණේ නැති message එකක්:** `🤔 සමාවෙන්න, ඒක තේරුණේ නැහැ. අංකය හරි නම හරි type කරලා එවන්න:` / `🤔 Sorry, I didn't understand that. Type the number or the name:` — ඊට පස්සේ ඉන්න menu එකම ආපහු එනවා.

**ප්‍රශ්නයක් ඇහුවොත් (උදා: "netflix price කීයද?") — Keyword උත්තරේ:**
```
🔎 *මෙන්න විස්තර:*
• [Item නම] — LKR [මිල] · Delivery: [Delivery] · Warranty: [Warranty]
• ...

🛍️ Order කරන්න *menu* එවන්න.
⚠️ [ඩොලර් නිවේදනය]
```
English: `🔎 *Here are the details:*` + `🛍️ Send *menu* to order.`

උත්තරේ හොයාගන්න බැරි වුණොත්: `🤔 සමාවෙන්න, ඒකට උත්තරේ හොයාගන්න බැරි වුණා. Product එකේ නම එවන්න (උදා: netflix price), නැත්තම් *menu* එවන්න.` / `🤔 Sorry, I could not find an answer for that. Send a product name (e.g. netflix price), or send *menu*.`

**Voice note එකක් එව්වොත්:** `🎤 Voice note එක ලැබුණා. සමාවෙන්න, දැනට voice තේරුම් ගන්න බැහැ — කරුණාකර type කරලා එවන්න.` / `🎤 Voice note received. Sorry, I cannot understand voice yet — please type your message.`
(AI key එක දාලා තියෙනවා නම්: `🎤 ඔබ කිව්වේ: "[කියපු දේ]"` කියලා එවලා ඒකට උත්තර දෙනවා.)

**Reminders (auto යන ඒවා):**
- ගෙවීම පරක්කු වුණාම (පැය 3කින්): `⏰ මතක් කිරීමක්: ඔබේ Order *[Order ID]* එකට තාම payment එක ලැබිලා නැහැ.\n💰 Total එක: LKR [Total]\nමුදල් ගෙවලා screenshot එක එවන්න.` + Payment Details සම්පූර්ණයෙන්ම
- Renewal (ඉවර වෙන්න දවස් 2කට කලින්): `🔄 ඔබේ *[Item නම]* එක ඉවර වෙන්න ළඟයි! Renew කරන්න LKR [මිල] යි. Order කරන්න *menu* එවන්න.`

---

## 15. ඔයාට (Owner ට) එන Notifications

**අලුත් Order එකක් (bot එකෙන්):**
```
🛒 *NEW ORDER [Order ID] — DIMUWA PREMIUM TOOL SERVICE*
👤 Name: [Customer නම]
📱 Customer: [Customer number එක]
📦 Items:
• [Item නම] — LKR [මිල]
💰 Total: LKR [Total]
📝 Details: [Customer එවපු විස්තර]
💳 Payment: customer says PAID
🧾 Proof: [proof විස්තර / (screenshot below)]
⚠️ [Dollar notice - EN]
Status mark කරන්න: .paid [Order ID] | .processing [Order ID] | .delivered [Order ID]
```
Screenshot එකක් තියෙනවා නම් ඒකත් forward වෙනවා.

**Website Order එකක්:**
```
🛒 *WEBSITE ORDER [Order ID] — DIMUWA PREMIUM TOOL SERVICE*
📱 Customer: [Customer number එක]
📦 [Order විස්තරය]
💰 Total: LKR [Total]
📝 Full order text:
[Website එකෙන් ආපු සම්පූර්ණ text එක]

Customer ට payment details යැව්වා — screenshot එක ආවම මෙතනට forward කරනවා.
```

**Problem Report එකක්:**
```
⚠️ *Order Problem Report — DIMUWA PREMIUM TOOL SERVICE*
📱 Customer: [Customer number එක]
📝 Problem: [ප්‍රශ්නය]
🖼️ Screenshot: sent by customer (forwarded below) / none
```

**Customer "Contact seller" තේරුවොත්:**
```
📞 *Customer wants contact — DIMUWA PREMIUM TOOL SERVICE*
👤 Name: [නම]
📱 Customer: [number එක]
📦 Items:
• [Item නම] — LKR [මිල]
💰 Total: LKR [Total]
📝 Details: [විස්තර]
```

---

## 16. Owner Commands වලට එන Replies (ඔයා type කරන ඒවා)

| Command | Reply එක |
|---|---|
| `.ping` | `🏓 Pong! Shop Bot is running.` |
| `.status` | `🤖 DIMUWA PREMIUM TOOL SERVICE\nUptime: [විනාඩි] min\nOrders this session: [ගණන]\nProducts: 21\nPaused chats: [ගණන]` |
| `.orders` | `🧾 *Recent orders*` + `[Order ID] \| [Status] \| LKR [Total] \| [Customer]` (අන්තිම 10) / නැත්තම් `No orders yet.` |
| `.paid/.processing/.delivered <id>` | `✅ [Order ID] → [Status]` / හම්බුණේ නැත්තම් `Order not found: [ID]` |
| `.sold <item නම>` | `❌ SOLD OUT: [Item නම]` හරි `✅ Back in stock: [Item නම]` / `Item not found. Use part of the exact item name.` |
| `.off <number>` | `🚫 [number] ට bot එක OFF කළා. දැන් ඒ number එකට කිසිම reply එකක් යන්නේ නැහැ.\nආපහු on කරන්න: .on [number]` |
| `.on <number>` | `✅ [number] ට bot එක ON කළා.` (code එකෙත් තියෙනවා නම් warning එකකුත් එනවා) |
| `.offlist` | `🚫 *Bot OFF numbers*` + list එක / `🚫 Bot OFF කරපු numbers නැහැ.` |
| `.pause <number>` | `⏸️ [number] chat එකේ bot එක පැය 3කට pause කළා...` |
| `.resume <number>` | `▶️ [number] chat එකේ bot එක ආපහු start කළා.` |
| `.polltest` | `✅ Poll test sent! (id: ...)` / `❌ Poll test FAILED: [error]`; tap කළොත් `✅ Poll tap received! Poll එක වැඩ කරනවා.` |
| වැරදි number එකක් | `⚠️ හරි number එකක් දෙන්න. උදා: .off 0771234567` |
| Owner number එක off කරන්න හැදුවොත් | `⚠️ Owner number එක off කරන්න බැහැ — owner ට හැමවෙලේම වැඩ.` |
| වෙන ඕනම `.` command එකක් | `Owner commands: .ping \| .polltest \| .status \| .sold <item name> \| .orders \| .paid <id> \| .processing <id> \| .delivered <id> \| .off <number> \| .on <number> \| .offlist \| .pause <number> \| .resume <number>` |

---

*මේ file එක index.js එකෙන් auto extract කරපු එකක් නෙවෙයි — code එකේ තියෙන exact wording එකමයි. Message එකක් වෙනස් කරන්න ඕන නම් කියන්න, code එකේ හදලා දෙන්නම්.*
