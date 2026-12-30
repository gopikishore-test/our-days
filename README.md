# Our Days 💕

A private calendar for two. Mark the days that matter, such as anniversaries, birthdays and trips. Attach photos and love notes, and see the same calendar on both phones.

It runs as a website you can add to your home screen on iPhone and Android, and the same code also builds as a native Expo app.

**Live site:** https://gopikishore-test.github.io/our-days/

> This repo holds only the app's code. Your days, notes and photos are stored in a separate **private** repo (see [Where your data lives](#where-your-data-lives)).

---

## Features

| | |
|---|---|
| 🗓️ **Calendar** | Month view and a whole-year view. Tap the month title to jump to any date, or **Today** to come back. |
| ⏳ **Countdown** | A big countdown to your next special day, plus "days together". |
| 🔁 **Yearly repeat** | Anniversaries and birthdays come back every year and show how many years it has been. |
| 🖼️ **Photo cards** | A collage card of the month's photos and of the whole year's photos, in the Calendar tab. |
| ✨ **Recap images** | **Make a recap image** on the month and year photo cards creates a Story-size picture (1080×1920) to save or share: a polaroid scrapbook for a month, a heart mosaic for a year. It uses your own colour, names and "days together", and shows who added each day. Web version only for now. Can be switched off in Settings. |
| 👤 **Who added it** | Each day and list item shows who added it, using the name set in that person's Settings. |
| 📷 **Multiple photos** | Several photos per day, kept at original quality. Tap a photo to see the original. |
| 💌 **Notes** | A little memory or love note on each day. |
| 💭 **On this day** | Memories from today's date in past years, shown on Home. |
| 📝 **Our list** | A shared bucket list and to-do list, with a "Pick one for us" button. |
| 🔔 **Reminders** | Notifications before and on the day (phone app only, not in the browser). |
| 🔒 **Privacy lock** | A 4-digit PIN, plus Face ID or fingerprint in the phone app. |
| ⚙️ **Switch features on and off** | Every feature above can be turned on or off in Settings. Turning one off only hides it, and your data is kept. Settings are saved on each device, so you can each set the app up your own way. |
| 😀 **Any emoji** | Pick any emoji for a day: copy one and tap Paste, or type it. |
| 🔄 **Sync** | Both phones read and write the same private GitHub repo. |

---

## Using it

### On your phone
1. Open the live site link above.
   - **iPhone:** in Safari, tap Share, then **Add to Home Screen**.
   - **Android:** in Chrome, tap ⋮, then **Install app** or **Add to Home screen**.
2. Open **Settings → Sync with GitHub** and enter your data repo and access token (see below).
3. Tap **Sync now**. It should say "Synced" with the time.

The app also syncs when you open it, when you come back to it, and a moment after every change.

### Where your data lives

Your data goes in a **private** GitHub repo, for example `your-name/our-days-data`:

```
data.json            all days, the list, names and the "together since" date
photos/
  <id>.jpg           original photo, uploaded untouched
  <id>-thumb.jpg     small preview used in lists
```

Only someone with the access token can read it. This public repo and website contain none of your data.

### Setting up sync

1. **Create a private repo** for your data, for example `our-days-data`, and tick "Add a README" so it isn't empty.
2. **Create an access token** at GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token:
   - Repository access: **Only select repositories** → pick your data repo.
   - Permissions → Repository permissions → **Contents: Read and write**.
   - Copy the token (it starts with `github_pat_`). GitHub shows it only once.
3. **Enter both in the app:** Settings → Sync with GitHub → repo as `owner/our-days-data`, plus the token.
4. **Your partner** uses the same repo name and token. You can send them the token privately, or invite their GitHub account as a collaborator on the data repo so they make their own.

How conflicts are handled:
- Each day, list item and photo has an ID.
- If you both edit the same item, the newer edit wins.
- Deletions sync too.

---

## Privacy and security

- The data repo is **private**. Keep it that way.
- The token is stored only in each device's own browser or app storage and is never uploaded. It is limited to the data repo. Treat it like a password and revoke it from GitHub if a phone is lost.
- The privacy lock keeps casual snoopers out. On the web it is PIN-only, and the data on the device is **not encrypted**. Real protection comes from your phone's passcode and the private repo.
- Deleting a photo in the app doesn't free space in GitHub, because git keeps old versions.
- GitHub recommends keeping a repo under about 1 GB. Original-quality phone photos are roughly 3–5 MB each, so that's a few hundred photos per GB.

---

## Limits

- Reminders don't work in the browser version, because websites can't schedule local notifications. Use the Expo phone app for those.
- Face ID and fingerprint unlock work only in the phone app, not the website.
- Photos are limited to 10 per pick, and the first sync of many large photos can be slow.
- Settings (names, colour, feature switches, together date, sync token, lock) are saved per device and never synced.

---

## Development

Built with [Expo](https://expo.dev) (React Native + react-native-web) and TypeScript.

```bash
npm install
npm run web                    # run in the browser (expo start --web)
npx expo start                 # run on a phone with Expo Go (scan the QR code)
npm run build:web              # production website → dist/
npx tsc --noEmit               # type-check
python3 scripts/make_icons.py  # regenerate the app icons (no extra libraries needed)
```

### Project layout

```
App.tsx                  tabs, Home, Calendar, day editor, Settings
src/
  types.ts               data types and default settings
  dates.ts               date helpers (next occurrence, yearly repeat, …)
  storage.ts             saves days, list and settings on the device
  photoStore.ts          photo files on phones
  photoStore.web.ts      photo storage in the browser (IndexedDB)
  photos.ts              photo picking, previews, older-format migration
  sync.ts                GitHub sync, merging and original-photo download
  recap/build.ts         gathers a month's or year's photos, stats, names and colour for a recap
  recap/renderRecap.web.ts   draws the recap card on a canvas and shares/downloads it
  recap/renderRecap.ts   phone-app stand-in (recaps are web-only for now)
  notifications.ts       reminder scheduling (phone app)
  lock.ts                PIN hashing and Face ID helpers
  emoji.ts               finds the emoji in pasted text
  styles.ts              shared styles
  components/
    CalendarBadge.tsx    little calendar icon that shows the chosen date
    DateField.tsx        calendar date picker for phones
    DateField.web.tsx    calendar date picker for the browser
    IdeasScreen.tsx      bucket list and date nights
    LockScreen.tsx       the lock screen
    PinPad.tsx           PIN keypad and PIN setup
    PhotoCard.tsx        month / year photo collage with the recap button
    RecapModal.tsx       recap preview with Share and Download
scripts/
  make_icons.py          generates the app icons
  postbuild.js           adds the home-screen icon and manifest to the website
assets/                  app icons and splash
.github/workflows/deploy.yml   builds and publishes the website
```

### Deploying

Every push to `main` builds the site and publishes it with GitHub Pages through the workflow in `.github/workflows/deploy.yml`.

One-time setup: in this repo, go to **Settings → Pages → Source → GitHub Actions**.

```bash
git add .
git commit -m "Describe your change"
git push
```

The site updates in about two minutes. Progress is shown under the **Actions** tab.

### Updating the app on your phones

After a deploy, close and reopen the app on both phones. If it still looks old, open the site URL in the browser and refresh. Update both phones before editing anything, because a phone running an older version can overwrite newer data.

---

Made with love 💕
