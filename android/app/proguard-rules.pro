# Release builds remove code and resources nobody uses (minifyEnabled + shrinkResources in build.gradle).
# Cautious on purpose: Capacitor and Cordova find plugins by name at run time, so nothing is renamed, and
# proguard-android.txt (not the -optimize variant) means nothing is rewritten.
-dontobfuscate

# Readable crash reports, and the attributes that run-time lookups need.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions,SourceFile,LineNumberTable

# Our own plugins and widgets.
-keep class com.rcreative.halalformosa.** { *; }

# Capacitor and Cordova bridges. The plugin list is a JSON / XML file, so R8 cannot see these uses.
-keep class com.getcapacitor.** { *; }
-keep class org.apache.cordova.** { *; }
-keep class com.onesignal.cordova.** { *; }

# capacitor-levelplay-ads names a consumer-rules.pro that is missing from its npm package.
-keep class com.capacitor.plugins.levelplay.** { *; }
# Consent SDKs it can use but we don't ship (package.json: levelplay.consentProvider = custom).
-dontwarn com.inmobi.**
-dontwarn com.usercentrics.**
