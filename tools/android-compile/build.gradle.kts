// Type-checks the whole app's Kotlin against the real Android classes, without the Android SDK. The classes come from
// Robolectric's android-all jar on Maven Central; the few AndroidX calls the app makes are declared in stubs/.
// It checks that the code compiles; it does not build an app. CI still does the real build.
plugins { kotlin("jvm") version "2.0.21" }
repositories { mavenCentral() }
dependencies { compileOnly("org.robolectric:android-all:16-robolectric-13921718") }
