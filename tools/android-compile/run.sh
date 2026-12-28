#!/bin/bash
# Usage: tools/android-compile/run.sh    (needs gradle and a JDK; downloads about 200 MB the first time)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/charge-dock-android-compile"
rm -rf "$WORK/src" && mkdir -p "$WORK/src/main/kotlin/app/chargedock"
cp "$HERE/settings.gradle.kts" "$HERE/build.gradle.kts" "$WORK/"
cp "$REPO"/app/src/main/java/app/chargedock/*.kt "$WORK/src/main/kotlin/app/chargedock/"
cp -r "$HERE/stubs" "$WORK/src/main/kotlin/"
# A stand-in for the generated R class: one entry for every resource name the code mentions.
{
  echo "package app.chargedock"; echo "object R {"
  grep -rhoE "\bR\.[a-z]+\.[A-Za-z0-9_]+" "$WORK/src" | grep -v "^R\.android" | sort -u | awk -F. '
    { if ($2 != k) { if (k) print "    }"; k = $2; print "    object " k " {" } print "        const val " $3 " = " NR }
    END { if (k) print "    }" }'
  echo "}"
} > "$WORK/src/main/kotlin/app/chargedock/R.kt"
cd "$WORK" && gradle compileKotlin --console=plain -q
echo "Android code compiles"
