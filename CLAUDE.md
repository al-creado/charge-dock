# Notes for Claude Code in this repository

## Before merging to main

Whenever the owner asks to merge `testing` into `main`, **stop and ask first**:

1. Tell them the current version number: the version name (`appVersionName` in `app/build.gradle.kts`) and the next build
   number (the version code is the GitHub workflow run number, so it is the last run number plus one).
2. Ask which version name they want for this release (keep the current one, or a new one such as 0.0.2).
3. Only after they answer, change `appVersionName` if they asked for a new one (commit it on `testing`), then merge.

Do this every time, even for small changes. The owner has asked for it.

## Other standing rules

- Work on `testing`. Only merge (fast-forward) to `main` when the owner says so, and push `main` then.
- The Android build and the Google Play upload only run on `main`. Do not run them on other branches.
- No secrets in the repository. The Play upload key and service account live in GitHub secrets.
- Do not create a pull request unless asked.
