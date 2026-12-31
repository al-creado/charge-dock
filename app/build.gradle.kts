plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// CI sets these for the Play Store build. Without them (a normal local or debug build) nothing changes.
val runNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1   // goes up on every build, which Play requires
val uploadKeystore: String? = System.getenv("UPLOAD_KEYSTORE_FILE")
val appVersionName = "0.0.11"   // the version people see; change it by hand for a new release

android {
    namespace = "app.chargedock"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.al.chargedock"   // the name on Google Play; the code stays in the app.chargedock namespace above
        minSdk = 26
        targetSdk = 36   // Google Play requires the newest or second newest Android version
        versionCode = runNumber   // a whole number Play uses to order builds; it must go up every upload
        versionName = appVersionName
    }

    // A fixed debug key, so a newer APK installs over an older one and keeps the owner's settings.
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        // The key that signs what is uploaded to Google Play. It lives in GitHub's secrets, never in the repository.
        if (uploadKeystore != null) {
            create("release") {
                storeFile = file(uploadKeystore)
                storePassword = System.getenv("UPLOAD_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("UPLOAD_KEY_ALIAS")
                keyPassword = System.getenv("UPLOAD_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (uploadKeystore != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // The dock page lives in ../web and is copied into the app's assets at build time.
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/web"))
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    testImplementation("junit:junit:4.13.2")
}

val syncWebAssets by tasks.registering(Sync::class) {
    from(rootProject.file("web")) { exclude("test/**", "node_modules/**") }
    into(layout.buildDirectory.dir("generated/web"))
}
tasks.named("preBuild") { dependsOn(syncWebAssets) }
