# Device checklist (Nothing Phone 1)

Tick each line pass or fail. Any fail is a bug to report.

## Install and preview
- [ ] The APK installs and **Charge Dock** appears in the app list.
- [ ] Opening the app shows the styled front page: dot-matrix title, a red **Open dock** button, and a start-when-charging card. The optional **Notifications** card says Off until you turn on access.
- [ ] **Open dock** shows the dock while the phone is not charging.
- [ ] **Open dock** shows the dock full screen and the screen stays on.
- [ ] The battery tile shows the real percentage and says **Charging** when plugged in.
- [ ] Rotating the phone keeps the layout intact in both directions.
- [ ] **Open dock** follows the phone: stand it up for portrait, turn it sideways for landscape, even with rotation locked.

## Screen saver
- [ ] **Screen saver settings** opens a page where Charge Dock can be chosen. If not, note what opened instead.
- [ ] With the screen saver set to **While charging**, plugging in and letting the screen time out shows the dock.
- [ ] The battery percentage on the dock matches the phone.
- [ ] The screen saver follows how the phone is held: it comes up in landscape when the phone is sideways and in portrait when it is upright, even with rotation locked. Turn the phone while it shows and the dock turns too.
- [ ] With the phone locked, then plugged in, the dock appears over the lock screen after the screen times out.
- [ ] There is no "hold the clock" line at the bottom, and holding the clock does nothing. Tapping the clock still toggles Night mode.
- [ ] The back button (or back gesture) leaves the dock, from **Open dock** and from the screen saver.
- [ ] One swipe up leaves the dock. From **Open dock** the first swipe from the very bottom edge is enough (it used to only show the navigation bar). In the screen saver, a swipe starting in the lower half of the screen works.
- [ ] A swipe up from the lower part of the screen leaves the dock, both from **Open dock** and from the screen saver (where the phone's own gesture bar is hidden). A sideways swipe still changes pages and does not leave.
- [ ] Unplugging leaves the dock.
- [ ] Holding the hex field or a slider in Settings never leaves the dock.

## Controls
- [ ] Tapping the clock tile toggles red night mode.
- [ ] **Dim** and **Bright** work, and the dock dims by itself after 22:00.
- [ ] Settings opens with the gear, and every setting changes the dock straight away.
- [ ] **Theme: Device** is the default and follows the phone's dark mode on the dock and on the front page. Turn dark mode on and off and check both.
- [ ] The front page's status bar area matches its theme (dark bar in dark, light bar with dark icons in light).
- [ ] A custom accent colour can be picked with the sliders and by pasting a hex code like `#3399ff`.
- [ ] Settings are still there after closing and reopening the dock.
- [ ] The **Turn down visual effects** switch is in Settings. With it off, the clock colon blinks and holding the battery tile for two seconds charges the ring up to 100% and flashes once (a single pulse, not a strobe). With it on, the colon is steady and holding does nothing.

## Tiles
- [ ] The clock takes about 60% of the screen and the tiles 40%. Page 1 has Battery and Next alarm, page 2 Battery details, page 3 This week. Swipe between them. Nothing is cut off in portrait or landscape, and the % sits in the middle of the battery ring.
- [ ] **Next alarm** shows your real next alarm and counts down. Set, change and delete an alarm in the Clock app and the tile follows. With no alarm it says "No alarm set".
- [ ] **Battery details** shows a believable temperature and voltage that change as the phone charges. °C/°F in Settings changes it.
- [ ] At your charge limit the Battery tile says **Paused**.

## Notifications (optional)
- [ ] With access off, the dock has no Notifications card and nothing else is missing.
- [ ] Turn access on from the front page and open the dock: a **Notifications** card appears with the right total and app names. It updates when one arrives or is cleared, and never shows any message text. Music and downloads are not counted.
- [ ] The card also appears in the screen saver, and disappears again if you turn access off.

## Arranging cards and the bottom buttons
- [ ] Settings, **Arrange cards**, Edit: drag a card with your finger; the others move out of the way. Leave and reopen the dock: the order is kept, also in the screen saver. **Reset** restores it.
- [ ] Back closes Arrange cards and shows the dock. A drag that goes upwards never closes the dock.
- [ ] Night, Dim and the gear are easy to hit. Upright, Night and Dim are a moon and a sun.
- [ ] Play Protect: tell me whether it still flags the app now that it only uses the internet permission.

## Overnight
- [ ] After a full night of charging the phone is not hot and the dock still shows the right time.
- [ ] Nothing flickers, and the layout drifts slightly but never looks broken.
- [ ] While charging, the battery tile uses the phone's own wording: **Charging rapidly** on a fast charger, **Charging slowly** on a weak one (a laptop USB port), plain **Charging** in between. The line under it starts with where the power comes from (Charger, USB or Wireless). Compare with the phone's lock screen; if they disagree, tell me which one is right.
- [ ] **Night** (tap the clock) paints the whole dock in your accent colour: pick blue or green in Settings and the night look turns blue or green. With the default red it looks red as before.
- [ ] The front page has a **Lock screen** switch, off by default. Turn it on, tap **Open dock**, press the power button (screen off), then press it again: you see the dock, not the lock screen. Swipe up: you land on the lock screen and still need your PIN or fingerprint.
- [ ] With the switch off, the dock does not show over the lock screen (it behaves as before).
- [ ] Turning the switch on and then closing and reopening the app keeps it on.
- [ ] Unplugged, the Battery tile shows only the percentage in its ring (no "Not charging" or "Plug in" words). Plug in and the words come back.
- [ ] With **Settings** open, the back button or back gesture closes Settings and shows the dock page. A second back, from the dock page, leaves the dock. This works in **Open dock** and in the screen saver.
- [ ] Online, the pages include **Battery details** and **Weather** (your city, the temperature now, one line for tomorrow, and the next sunrise or sunset). Switch °C/°F and 12/24-hour in Settings and the tile follows. Offline (aeroplane mode), the Tomorrow tile disappears and the others close up.
- [ ] **Dim in a dark room** is on by default in Settings. Turn the room lights off and the dock dims within a few seconds even at midday; turn a light on and it comes back. With the switch off it does not react to the room.
- [ ] Tapping the **Next alarm** tile opens your Clock app. Swiping across pages from that tile does not open it.
- [ ] The front page and Settings feel like an Android app: the system font, round Material-style buttons, grouped Settings lists (Appearance, Time and weather, Night and dimming, Effects), a back arrow at the top left of Settings, and Material-style switches (outlined when off, filled with a bigger thumb when on). Only the app name on the front page and the dock itself keep the dot-matrix look.
- [ ] Pressing a button on the front page or in Settings gives a tiny tick under your finger (if "touch vibration" is on in the phone's sound settings).
- [ ] Open the dock, tap **Next alarm** (the Clock app opens), then swipe back or press back: you land on the dock again, not on a black screen. A swipe up from the bottom edge still leaves the dock afterwards.
- [ ] With your phone's charge limit on (for example 80%), let it charge to the limit once. The dock says **Paused**. Unplug and plug in again from a lower level: the ring shows a small white mark at 80% and the tile says "To 80%" (it learned the limit). In Settings, **Battery, Charge limit**, set 80% by hand and the mark appears straight away without learning.
- [ ] While the phone is **Paused** at its limit, **Charge to 100%** appears at the bottom left. Press it: your notification shade pulls down and shows the phone's own "Charging paused. Charge to full this time" notification, and the dock says "Tap \"Charge to full this time\" in the notification". Tap that action: charging resumes and the dock shows Charging again with no limit mark for the rest of this charge. If the shade does not open, the battery settings open instead; tell me.
- [ ] With the limit switched off and the phone charging past 80%, the dock forgets the learned limit.
- [ ] The front page has a **Notifications** card with an Off/On pill and a **Notification access** button. Tap it: Android's notification access page opens (a sideloaded debug build may show a restricted-setting message; use App info, the three dots, Allow restricted settings). Turn on Charge Dock, come back: the pill says On.
- [ ] With access On, let the phone pause at its limit, then press **Charge to 100%** in the dock: the tile says "Asking your phone to charge to full…" and within a few seconds the phone resumes charging by itself and the dock says Charging, without you touching the notification. Check your phone's notification disappears. With access Off it pulls down the shade instead and the tile says to turn on Notifications in the app. Repeat once after installing an update, without touching the access setting.
- [ ] Turn the access off again in Android's settings: nothing else in the dock changes.

## Idle buttons, music, wake light and topping up
- [ ] Leave the dock alone for 10 seconds: the buttons fade out and the cards fill the screen with the same margin all round. One tap brings the buttons back and does nothing else.
- [ ] With notification access on, play music: a **Now playing** card appears. Play/pause, next and previous control your player. Stop the player and the card goes.
- [ ] **This week** shows the weather for today and the days ahead when online.
- [ ] Turn on **Wake light**, set an alarm 25 minutes ahead and leave the dock open: after 5 minutes the screen starts to brighten, warm from the bottom, and is fully bright when the alarm rings. Leave the dock: your normal brightness is back.
- [ ] Turn on **Full by your alarm** with your phone's limit at 80% and an alarm in the morning: at night the battery card says "full by" and the time, and in the morning the phone is at or near 100%. If not, tell me the battery level when you woke up.
- [ ] The **Notification access** button on the front page opens Charge Dock's own page, not the long list of apps.

## Dot-matrix look
- [ ] The battery is a round panel of dots with the number in the middle; the lit rim matches the level and its last dots pulse while charging. Your charge limit is a white mark on the rim.
- [ ] The clock, alarm and temperatures are lit dots among faint ones. The faint dots are not distracting in a dark room; if they are, tell me.
- [ ] Settings, clock font Mono or Sans: plain numbers and the thin ring come back.
- [ ] The charge limit is a thin white tick on the rim, and the dots between your level and the tick are a little brighter than the rest.
- [ ] Turn the media volume up and hold the battery card for the full charge-up: the flash has a sound. It is much quieter while the dock is dimmed, and silent with the media volume at zero.
- [ ] With the dock open and unplugged, plug in a charger: a full-screen dot animation plays for about 3 seconds (a bolt for fast charging, a plug for a normal charger, the USB sign for a computer, ripples for wireless), ending on the battery level. A tap closes it. The same animation plays when the dock or the screen saver opens while the phone is charging.
- [ ] When charging reaches the limit or 100%, a tick animation plays once. It does not play while the dock is dimmed, and neither plays with **Turn down visual effects** on.
- [ ] In **Settings** and **Arrange cards**, one swipe in from the side returns to the dock without pulling anything down, both from Open dock and in the screen saver. The back arrow is clear of the camera.
- [ ] Back on the dock after closing Settings, one swipe up from the bottom still leaves it.
- [ ] Turning the phone: the dock waits until it has been held still for a moment, a quick tilt does nothing, and upside down never flips it. Both landscape sides are the right way up, from Open dock and in the screen saver.
