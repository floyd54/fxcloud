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

# AGP 9 / R8 full mode: Room's own consumer rule (-keep class * extends
# androidx.room.RoomDatabase, visible in configuration.txt) now keeps
# only the class NAME - the no-arg constructor that Room instantiates
# WorkDatabase_Impl with, by reflection, gets stripped. The app then
# dies inside androidx.startup before the first frame ("Failed to
# create an instance of class ...WorkDatabase"; usage.txt listed
# public void <init>() as removed; field crash v0.5.6-v0.5.8, traced
# with the diagnostic recorder).
-keep class * extends androidx.room.RoomDatabase { <init>(); }

