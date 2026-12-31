# Getting Charge Dock onto Google Play

The build side is already in `.github/workflows/build.yml`. On every push to `main`, after the web tests and the debug
APK build pass, a `release` job builds a signed `.aab` and, once the secrets below exist, uploads it to the **internal
testing** track. Until the secrets exist the job still runs, makes an unsigned `.aab`, and skips the upload, so it never
fails for lack of setup. The signed bundle is also kept as the `charge-dock-release-aab` artifact on each run.

Production stays a button you press in Play Console. Nothing is ever published to everyone automatically.

## What only you can do

### 1. A developer account
Create one at https://play.google.com/console (one-time fee, identity check). The identity check can take days.

### 2. The app in Play Console
Create the app with the package name **`com.al.chargedock`** (it can never be changed afterwards). This is the app's `applicationId` in `app/build.gradle.kts`; the source code's own package (`app.chargedock`) is separate and does not have to match. Fill in:

- Name, short description (80 characters) and full description.
- App icon (512 x 512), a feature graphic (1024 x 500) and at least two phone screenshots.
- **Privacy policy**, a public web page. It is already written: `docs/privacy-policy.html`. To publish it for free, turn on
  GitHub Pages (repository **Settings > Pages**, deploy from branch `main`, folder `/docs`); it then appears at
  `https://al-creado.github.io/charge-dock/privacy-policy.html`. (GitHub Pages needs a public repository on a free
  account.) Paste that address into Play Console. Descriptions, data-safety answers and the images for the listing are in
  `store/`; `store/listing.md` has the wording. Regenerate the images any time with
  `NODE_PATH=$(npm root -g) node tools/make-store-assets.js`. The original, more general note: The honest short version: the app uses the internet only to fetch the weather
  (open-meteo.com) and a rough location from the connection (get.geojs.io); it stores its settings on the phone and
  collects, shares and sells nothing. GitHub Pages is a free place to host it.
- **Data safety** form: no data collected, none shared (the weather requests send no account, ID or personal data).
- **Content rating** questionnaire (nothing sensitive in the app).
- Target audience: adults or everyone; not designed for children.

Then upload the **first** build by hand (Production or Internal testing, "Create new release"). Take the `.aab` from the
`charge-dock-release-aab` artifact of any run once the signing key below is in place. Accept **Play App Signing** when
asked: Google keeps the real signing key and your key becomes the *upload key*.

### 3. The upload key (never committed)
On your computer, once:

```bash
keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

It asks for a password and some details. **Keep `upload.keystore` and its passwords somewhere safe** (a password manager).
If you lose it, Google can reset an upload key, but it takes a support request.

Make it pasteable. On Windows, in PowerShell, this puts the text straight onto the clipboard so nothing is lost in an
editor (then paste it into the GitHub secret):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload.keystore")) | Set-Clipboard
```

On Linux or macOS:

```bash
base64 -w0 upload.keystore > upload.keystore.base64
```

### 4. A service account for uploads
In Play Console: **Setup > API access**. Link or create a Google Cloud project, create a **service account**, create a
JSON key for it, then in Play Console **grant it access to the app** with permission to release to testing tracks
(the "Release to testing tracks" permission is enough; do not give it more).

### 5. Four secrets and one variable in GitHub
Repository **Settings > Secrets and variables > Actions**:

| Name | Kind | Value |
| --- | --- | --- |
| `UPLOAD_KEYSTORE_BASE64` | secret | the contents of `upload.keystore.base64` |
| `UPLOAD_KEYSTORE_PASSWORD` | secret | the keystore password |
| `UPLOAD_KEY_ALIAS` | secret | `upload` (or the alias you chose) |
| `UPLOAD_KEY_PASSWORD` | secret | the key password (the same as the keystore password if you did not set another) |
| `PLAY_SERVICE_ACCOUNT_JSON` | secret | the whole contents of the service account's JSON key |
| `PLAY_RELEASE_STATUS` | **variable** (optional) | `draft` until the app has left draft in Play Console; remove it afterwards |

Until the first manual upload is done and the app is out of draft, Play rejects an upload with status `completed`. Set
`PLAY_RELEASE_STATUS` to `draft` while that is the case.

## Before production

New personal developer accounts must usually run a **closed test with about 12 testers for 14 days** before Play lets the
app go to production. The exact numbers change, so read what Play Console shows under **Testing and release**. The internal
track needs none of this and works within minutes for up to 100 testers.

## Notes

- **Version numbers.** The version people see (`versionName`) is **0.0.11**, set in `app/build.gradle.kts` as
  `appVersionName`; change it by hand for a new release. The hidden build number Play uses to order builds
  (`versionCode`) must be a whole number that goes up on every upload, so it is the workflow run number. Play rejects a
  repeat, and it cannot be a "0.0.1" style value.
- **Debug and release use different keys.** The debug APK keeps using the committed debug key. The Play build uses the
  upload key, so a Play install and a sideloaded debug APK cannot update each other: uninstall one before installing the
  other (your settings do not carry across).
- **No key in the repository.** Only the debug key is committed (its password is `android` on purpose, and it is not used
  for Play). The upload key and the service account exist only in GitHub's secrets.
- **Screen savers on Play:** apps that provide a screen saver (a `DreamService`) are allowed. If review asks about the
  permissions, the only one is internet, for the weather line.
- **Target Android version.** Play only accepts apps that target a recent Android version, and the requirement moves up
  roughly once a year (in late 2026 it is Android 16, API level 36, and the upload says so if you are behind). The app's
  target is `targetSdk` in `app/build.gradle.kts`; raising it also needs a matching Android Gradle Plugin
  (`build.gradle.kts`) and Gradle (`gradle/wrapper/gradle-wrapper.properties`).

## Release notes

The release notes testers see come from `release-notes/whatsnew-en-US` in the repository. The build sends that file to Google Play
with each release (the `whatsNewDirectory` setting on the upload step), so there is nothing to paste into Play Console. Play allows
500 characters. Update the file for each release before merging; a test fails if it is empty or longer than 500 characters.

## Choosing which track the build goes to

The release job uploads to the track named in the repository **variable** `PLAY_TRACK` (Settings > Secrets and variables >
Actions > **Variables**). If it is not set the build goes to **internal** testing.

| `PLAY_TRACK` | Where it goes |
| --- | --- |
| `internal` (or not set) | Internal testing |
| `alpha` | The first **Closed testing** track Play Console creates (called "Alpha" in the API) |
| `beta` | Open testing |
| the name of a closed track you created | That closed track (use the exact track name shown in Play Console) |
| `production` | Everyone. Leave this for a deliberate decision. |

For closed testing set `PLAY_TRACK` to `alpha` (or your own closed track's name). Testers on that track get each new
build as an update through Play, a few minutes to hours after it uploads.

What must exist first:
- the secrets in step 5 above, **including `PLAY_SERVICE_ACCOUNT_JSON`**. Without it the upload step is skipped;
- the first release of the app done by hand in Play Console, because Play refuses uploads of a finished release to an
  app that is still a draft. Until then set the variable `PLAY_RELEASE_STATUS` to `draft` (the build then appears as a
  draft you publish in the console);
- the service account given permission for that track in Play Console (Users and permissions).

## Notification access and the Play listing

The app has an optional notification listener (`ChargingNotificationListener`) for three features: the Now playing card (Android only
lets an app with this access see and control what is playing), the
Notifications card (how many each app has waiting) and the Charge to 100% button, which presses the phone's own
"Charge to full this time" notification button. Play treats notification access as sensitive, so be ready for these:

- **Disclosure.** The front page shows a card, before the user goes to Android's settings, that says what the access is for and
  what the app will not do. The privacy policy says the same. Keep all three in step if the behaviour ever changes.
- **Data safety form.** The listener sees each notification as it arrives but only reads which app posted it and the labels of its
  buttons, on the phone, and stores and sends nothing, so "no data collected" is still accurate. If Play asks, describe it exactly that way.
- **Permissions declaration.** If Play Console shows a permissions or sensitive-access form for notification access, answer that
  it is optional, user-granted, and used only to count notifications per app, to show and control what is playing, and to press one charging button.
- **If review objects,** the fallback is already in the app: without the access the button pulls the notification shade down and the
  Notifications card is not there. Remove
  the service from `AndroidManifest.xml` and the app still works.

