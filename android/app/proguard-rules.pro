# R8 rules for the release build (Play's DEX-optimization notice,
# 2026-12: obfuscation was 0%).

# JNI is a name contract: libfxcloud.so resolves these through
# Java_de_frischux_fxcloud_FxCore_<method> - renaming either side
# breaks every crypto call silently (the JVM vectors run unminified
# and would not catch it).
-keepclasseswithmembernames,includedescriptorclasses class * {
    native <methods>;
}
-keep class de.frischux.fxcloud.FxCore { *; }

# WorkManager discovers workers through the manifest and instantiates
# them by name.
-keep class * extends androidx.work.ListenableWorker { *; }

# The biometric prompt talks to the framework over its own names.
-dontwarn androidx.biometric.**
