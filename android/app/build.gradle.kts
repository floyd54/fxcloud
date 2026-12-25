// S2: the real screens (concepts/android.md). The XML frame from S1
// stays - it is the shape that proved itself on the device - and the
// Compose view fills what is below the header.
plugins {
    id("com.android.application")
    // Kotlin 2.x requires the Compose compiler as its own plugin; the
    // version tracks the Kotlin toolchain AGP 9 ships (2.2.10).
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.10"
}

android {
    namespace = "de.frischux.fxcloud"
    compileSdk = 36

    defaultConfig {
        applicationId = "de.frischux.fxcloud"
        minSdk = 26
        targetSdk = 36
        versionCode = 30
        versionName = "0.5.1"
        ndk {
            abiFilters += listOf("arm64-v8a")
        }
    }

    buildFeatures {
        compose = true
    }

    signingConfigs {
        // A committed debug keystore (the standard android debug
        // credentials): every debug build - this machine and CI's
        // release APK alike - signs with the same certificate, so
        // assetlinks.json can pin one fingerprint for passkeys
        // (concepts/android.md, passkey login). A debug key in the
        // repository is normal practice; it opens nothing.
        getByName("debug") {
            storeFile = file("../debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        create("play") {
            // CI hands in the upload key from the repository secrets
            // (PLAY_KEYSTORE_*); without them - local builds, the debug
            // workflow - storeFile stays null and release falls back to
            // the debug key, so nothing ever fails to build.
            val path = System.getenv("PLAY_KEYSTORE_FILE")
            if (!path.isNullOrBlank()) {
                storeFile = file(path)
                storePassword = System.getenv("PLAY_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("PLAY_KEY_ALIAS")
                keyPassword = System.getenv("PLAY_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            // Play's DEX-optimization notice asked for obfuscation, and
            // the first R8 build (0.4.24/0.5.0-rc) crashed at startup -
            // without a stacktrace the keep rules cannot be trusted yet.
            // Minify stays off until the trace says which class R8 ate;
            // proguard-rules.pro (JNI contract, WorkManager) is ready for
            // that day, and the notice's deadline is February 2027.
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = signingConfigs.findByName("play")
                ?.takeIf { it.storeFile != null }
                ?: signingConfigs.getByName("debug")
        }
    }

    packaging {
        jniLibs {
            // cargo-ndk's -o drops the fxcffi cdylib next to ours too;
            // libfxcloud.so links it statically (NEEDED: libc, libdl
            // only), so the second .so would be dead weight.
            excludes += "**/libfxcffi.so"
        }
    }
}

dependencies {
    // Compose for the S2 screens (A2); the BOM pins every androidx.compose
    // artifact, activity-compose brings the setContent entry point.
    val composeBom = platform("androidx.compose:compose-bom:2026.06.01")
    implementation(composeBom)
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.compose.material3:material3")
    // The toolbar's pictograms (the field report: words do not fit a
    // phone width) - the extended set for eye, sort, grid, timeline.
    implementation("androidx.compose.material:material-icons-extended")

    // Fingerprint unlock (concepts/android.md): the biometric prompt
    // over the auth-bound Keystore key.
    implementation("androidx.biometric:biometric:1.1.0")
    // ... and the modern fragment it and the activity-result APIs need:
    // old transitive edges below1.3.0 would win the resolution and
    // lint's InvalidFragmentVersionForActivityResult fails the bundle.
    implementation("androidx.fragment:fragment:1.9.1")

    // Folder sync (concepts/android.md): the periodic catch-up.
    // Plain work-runtime - the Worker is synchronous like every other
    // thread in the app; no coroutines anywhere.
    implementation("androidx.work:work-runtime:2.9.1")

    // Host-side golden-vector tests only (concepts/android.md A4).
    testImplementation("junit:junit:4.13.2")
    // Reading the committed fixtures on the JVM (android's org.json is
    // not on the host classpath).
    testImplementation("org.json:json:20260814")
}
