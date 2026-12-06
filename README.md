# Kharcha: a budget tracker for college students

Kharcha reads the transaction SMS your bank already sends you (UPI, cards, AutoPay mandates) and shows you where your money goes. It splits spending into categories like food delivery, groceries, transport, going out, compares each month with the last, finds subscriptions and repeat payments, and tracks a budget for each category.

No bank login and no server. Everything is parsed and stored on your phone.

## Features

- **Automatic tracking.** Android: reads bank SMS from the inbox and syncs new ones each time you open the app. iPhone: a Shortcuts automation captures bank SMS as they arrive (see below).
- **Categories built for students.** Food delivery (Zomato, Swiggy), groceries (Zepto, Blinkit, Instamart), transport (Uber, Ola, Rapido, metro), restaurants and cafes, going out and alcohol, shopping, subscriptions, bills and recharge, movies, education, health, and money sent to people.
- **Learns your merchants.** Recategorise one payment and tick "always", and every past and future payment to that merchant follows.
- **Home dashboard.** Month total, budget progress with a pace marker, a projected month-end total, a daily cumulative chart against last month, a category donut, and top places.
- **Insights.** For example: "Food delivery is up 48% vs this point last month", "11 late-night food orders this month", "62% of spending happens Fri–Sun".
- **Trends.** A 6-month stacked chart, filterable by category. A month-vs-month table flags *high* and *low* brackets against your 3-month average, and a money in vs out table.
- **Subscriptions and repeats.** Detects AutoPay/e-mandates and same-amount monthly or weekly payments, with the next expected date.
- **Budgets.** Set an overall cap and a cap per category. A "use avg" shortcut suggests a budget from your history.
- **Other ways in.** iPhone Shortcuts inbox file, bank statement CSV, pasted SMS, an *SMS Backup & Restore* XML, or cash spends added by hand.
- **Analyse with Claude.** On the Import tab, share a CSV of your transactions (Android share sheet: Drive, WhatsApp, Gmail, the Claude app) or copy them as text to paste into a chat. It leaves out account numbers, UPI IDs and SMS text, and can hide the names of people you paid or got money from.
- **Backup.** Export and restore JSON. Demo data is included so you can try everything first.

### Banks and formats the parser handles
HDFC (UPI "debited… to VPA", "Sent Rs… To", card "spent on… at", "Txn Rs… At"), SBI ("debited by… trf to"), ICICI ("debited for…; X credited"), Axis ("UPI/P2M/…/MERCHANT"), Kotak, credit-card "Thank you for using your card", e-mandate debits, and credits. It ignores OTPs, payment reminders ("will be debited"), declined transactions, UPI collect requests and promos. See [`tests/parser.test.mjs`](tests/parser.test.mjs).

If a format from your bank isn't picked up, add the SMS as a test case and adjust the patterns in [`www/js/parser.js`](www/js/parser.js).

## Use it on iPhone

**Open https://he8mychicken474.github.io/kharcha/ in Safari → Share → Add to Home Screen.** It runs full-screen and works offline, and your data stays on the phone.

iOS doesn't let any app read SMS or other apps' notifications, so on iPhone transactions come in three ways:

1. **Auto-capture with a Shortcuts automation (iOS 17+).** A *Message* automation saves every bank SMS to `iCloud Drive/Shortcuts/kharcha-inbox.txt` as it arrives. In Kharcha, tap **Import → Sync iPhone inbox** and pick that file. Duplicates are skipped, so you can re-import the same file any time. The in-app guide (*Import → How to set up the Shortcut*) walks through it:
   - Shortcuts → Automation → **+** → **Message**. Sender *Any*, *Message Contains* empty, **Run Immediately**, *Notify When Run* off → New Blank Automation.
   - **Match Text**: `(?i)(debited|credited|spent|sent rs|withdrawn|txn|mandate)` on *Shortcut Input*.
   - **If** *Matches* has any value → **Text**: `@@ ` + *Current Date* (ISO 8601), then a new line and *Shortcut Input* → **Append to Text File** `Shortcuts/kharcha-inbox.txt`, *Make New Line* on.
2. **Bank statement CSV** for past months. HDFC/SBI/ICICI/Axis/Kotak layouts are handled, and rows already captured from SMS are merged rather than added twice.
3. **Paste SMS** or add spends manually.

## Install on Android

1. Open the repo's **Releases → Latest build** and download `kharcha.apk`. Each push to `main` rebuilds it with GitHub Actions. It is also under *Actions → latest run → Artifacts*.
2. Open the APK on your phone and allow installing from this source.
3. Open Kharcha. On the first sync, allow **SMS** permission.

> The APK is debug-signed and meant for sideloading. Google Play limits which apps can use READ_SMS, so a Play Store release would need a permission declaration or a different input method, such as notification listening or account aggregator APIs.

## Try it in a browser

The same app runs in any browser, without automatic SMS reading:

```bash
npx http-server www -p 8080 -c-1     # then open http://localhost:8080 and tap "Load demo data"
```

## How it works

```
www/                     the whole app (plain ES modules, no build step)
  js/parser.js           SMS → {amount, type, merchant, account, mode, date}
  js/categories.js       categories + keyword matching + "person VPA" detection
  js/analytics.js        monthly totals, comparisons, recurring detection, insights
  js/store.js            localStorage persistence, dedupe, learned merchant rules
  js/charts.js           tiny SVG charts (donut, stacked bars, pace line)
  js/app.js              UI: Home / Trends / Activity / Budgets / Import
  js/sms-source.js       bridge to the native plugin
  js/importers.js        iPhone Shortcuts inbox file + bank statement CSV
  js/export.js           analysis CSV, share sheet / download, clipboard
  js/demo.js             generates 4 months of realistic bank SMS for the demo
android/                 Capacitor 7 Android shell
  app/src/main/java/app/kharcha/budget/SmsReaderPlugin.java   reads content://sms/inbox
tests/                   node:test suites (npm test)
```

Privacy: the native plugin drops any SMS without money and transaction words before passing it on. The JavaScript keeps only parsed transactions and the original transaction text, and the app makes no network requests.

## Develop

```bash
npm install
npm test                 # parser + analytics tests
npx cap sync android     # copy www/ into the Android project
cd android && ./gradlew assembleDebug   # needs Android SDK + JDK 21
```

## Roadmap ideas
- Live SMS listener (BroadcastReceiver) and a notification when a budget is about to be crossed
- Split bills with friends and track who owes what
- Home-screen widget with today's spend
- Savings goals; semester view (Aug–Dec, Jan–May)
- Encrypted cloud backup (opt-in)
