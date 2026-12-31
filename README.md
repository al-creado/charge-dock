# Charge Dock

A minimal bedside dock for an Android phone on a charger: a big dot-matrix clock with the temperature, and tiles for
battery, your next alarm and battery details, plus a week view, on three swipeable pages beside a big clock, in the spirit of iPhone StandBy. It starts by itself while the phone is charging.
Built for the Nothing Phone (1), and it should run on any Android 8 or newer phone.

## Get the app

1. Open the **Actions** tab of this repository and pick the latest successful **build** run (one runs on every merge to `main`).
2. Download the artifact **charge-dock-debug-apk** and unzip it. It contains `app-debug.apk`.
3. Copy the APK to your phone, open it, and allow installing from that app when Android asks.

## Open it any time

Open **Charge Dock** and tap **Open dock**. It works whether or not the phone is charging. Swipe up from the bottom to leave.

## Set it up to start when charging (once)

1. Open **Charge Dock** and tap **Screen saver settings**.
2. Choose **Charge Dock** as the screen saver.
3. Set **When to start** to **While charging**.

From then on, when the phone is charging and the screen would go idle, the dock appears.
It shows after the normal screen timeout, not the instant you plug in.


### If your phone has no Screen saver setting

Some phone makers hide it. Use a free automation app such as MacroDroid or Tasker with this rule:
when the charger connects, open Charge Dock, then tap **Preview dock** (or launch it directly).
Preview keeps the screen on while it is showing.

## Permissions

Internet (for the weather line) and Expand status bar (an ordinary permission with no prompt, used only by the Charge to 100% button to pull the notification shade down). Notification access is optional and off until you turn it on: it gives the dock a Notifications card (how many each app has waiting) and a Now playing card, and lets the Charge to 100% button press your phone's own button for you. The app looks only at which app posted a notification, the labels of its buttons, and the title, artist and progress of what is playing, never at notification titles or message text, and stores and sends nothing. No list of your apps, no storage.

## Keeping the dock over the lock screen

Android does not let an app replace the real lock screen, but the dock can sit on top of it. On the app's front page,
turn on **Lock screen** and then tap **Open dock**. While the dock is open, waking the phone shows the dock instead of
the lock screen. Swipe up to leave; the phone is still locked and asks for your PIN, fingerprint or face as usual.
Nothing is unlocked by this. The screen saver already shows over the lock screen while charging.

## Arranging the cards

In Settings, **Arrange cards** shows the pages. Drag a card to where you want it; the order is saved as you go and **Reset** puts
the usual one back. Two cards share a page and This week has one to itself. Cards with nothing to show (Weather when offline,
Notifications without access) are left out and return to their place later.

## Buttons that get out of the way

After 10 seconds without a touch the bottom buttons fade out and the cards fill the screen. The first tap only brings the
buttons back. Turn this off in Settings, **Hide buttons when idle**.

## Before your alarm

Both are off until you turn them on in Settings, and both need the dock to be on screen (the screen saver counts).

- **Wake light**: for the 20 minutes before your next alarm the screen brightens slowly like a sunrise, stays bright for 10
  minutes after it, then hands the brightness back to the phone. Pressing **Dim** turns it off for that alarm.
- **Full by your alarm**: the phone waits at its charge limit overnight, and the dock presses the phone's own "Charge to full
  this time" button in time to be full by the alarm (about 65 minutes before, from 80%). It needs notification access. If the
  button is not there it looks again every five minutes, and it never opens anything on screen.

## Now playing

With notification access on, a card shows the song and artist, how far along it is, and previous, play/pause and next. It is
only there while something is playing or paused.

## Weather, dark rooms and the Clock app

- **Weather** (its own card): your city, the temperature now and the sky, one line for tomorrow (its high and low, or the rain if
  it is likely), and the next sunrise or sunset. It uses the same weather request as the temperature on the clock and needs no extra permission. When you are
  offline the card is hidden and the others close up.
- **Dim in a dark room** (Settings, on by default): the phone's light sensor dims the dock when the room is dark, even
  outside your dim hours, and brings it back when you turn a light on. It needs Auto-dim on. The sensor needs no permission.
- **Tap the Next alarm tile** to open your phone's Clock app and set tomorrow's alarm.

## Look

With the Dot font (the default) the clock and the numbers on the cards are dot matrices, lit dots among faint unlit ones, and the
battery is a round 25 x 25 matrix like the Glyph Matrix: the level runs round the rim in your accent colour, a white tick shows
the charge limit with the stretch still to charge a little brighter, and the leading dots pulse while charging. The Mono and Sans fonts keep plain numbers and the thin ring.

The dock keeps its Nothing dot-matrix look. The front page and Settings use the system font and Android-style
(Material 3) parts: round buttons, grouped lists, outlined switches and a back arrow, with a small haptic tick on presses.

## Charge limit

If your phone stops charging at a limit (for example 80%), the battery ring shows a small white mark where it will stop, and
the tile says "To 80%" instead of a time to full. Android does not tell apps what the limit is, so the dock either uses the
number you set in Settings (**Battery, Charge limit**: Auto, 50% to 95% in steps of 5, or None) or, on Auto, learns it: when
the phone is plugged in but holding below full, that percentage is remembered on the phone and never sent anywhere.

While the phone is paused at its limit a **Charge to 100%** button appears at the bottom left. Android gives apps no way to lift
the phone's own limit, but the phone posts its own notification with a "Charge to full this time" button while it is paused.
If you have turned on **Notification access** (front page, Notifications card), the button presses that notification button
itself and the tile says "Asking your phone to charge to full". Without access it pulls the notification shade down so that
notification is on screen to tap (or opens the battery settings if the shade will not open). The dock stops showing the mark
until you unplug.

## The tiles

- **Battery**: charge level, and whether it is charging (Charging, Charging rapidly or Charging slowly, the phone's own wording, plus whether the power comes from a charger, USB or wireless), **Paused** (plugged in but holding at your charge limit) or full.
- **Charging animations**: plugging in, or opening the dock while charging, plays a short dot-matrix animation that depends on the charger (fast, normal, USB or wireless), and another plays when charging reaches your limit or 100%.
- **Notifications** (only with notification access on): how many are waiting, and the busiest apps. Names and counts only.
- **Next alarm**: the time of your phone's next alarm and how long until it rings. It reads the alarm clock directly,
  so it needs no permission.
- **Battery details**: temperature (°C or °F in Settings), voltage and battery health.

## Using the dock

- Swipe the tiles left and right, or tap the dots, to change page.
- **Night** (or tap the clock) turns everything the colour you chose as your accent (red by default), dark and easy on the eyes. **Dim** dims or brightens by hand.
- The gear opens **Settings**: clock font, theme (device default, dark or light; the front page follows it too), accent colour
  (including a custom colour you can paste as a hex code), 12 or 24-hour time, week start,
  and the hours and level for auto-dim.
- A swipe up from the lower part of the screen, the power button, or unplugging leaves the dock.
- Settings also has a **Turn down visual effects** switch. Turn it on for a steady clock colon and no hidden full-screen effects.

## Notes

- Weather is sample data for now (the temperature on the clock tile is marked "sample").
- The app works fully offline. There is no alarm yet.

## Development

- `web/` is the dock page, plain HTML, CSS and JavaScript, with its fonts bundled. `app/` is the Android
  app that hosts it in a `WebView` and runs it as a screen saver. The page is copied into the app at build time.
- Page tests: `NODE_PATH=$(npm root -g) node --test "web/test/*.test.js"` (needs Playwright).
- Pure Kotlin logic can be tested without the Android SDK: `tools/kotlin-tests/run.sh`.
- GitHub Actions runs the page tests, the Android unit tests, and builds the debug APK whenever something is merged to `main`.
  The Android build only runs on `main`; on other branches only the page tests can be run by hand (Actions tab, **build**, **Run workflow**).
- Design: `docs/superpowers/specs/`. Plan: `docs/superpowers/plans/`.

## Google Play

The app's version is 0.0.12. Every push to `main` also builds a release bundle and, once the secrets are set up, uploads it to Play's internal testing track. The setup steps (developer account, upload key, service account, store listing) are in [docs/PLAY_STORE.md](docs/PLAY_STORE.md).
