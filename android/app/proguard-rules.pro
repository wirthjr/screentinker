# Socket.IO & OkHttp
-keep class io.socket.** { *; }
-keep class okhttp3.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**

# WebRTC (Native JNI bindings used for live video)
-keep class org.webrtc.** { *; }
-keep class io.getstream.webrtc.** { *; }

# Google MediaPipe Tasks Vision (Native JNI bindings used for hand/audience tracking)
-keep class com.google.mediapipe.** { *; }
-keep class com.google.protobuf.** { *; }
-dontwarn com.google.mediapipe.proto.**
-dontwarn javax.lang.model.**
-dontwarn autovalue.shaded.**

# Media3 / ExoPlayer (HLS, RTSP reflection loading)
-keep class androidx.media3.** { *; }
-keep class androidx.media3.exoplayer.hls.** { *; }
-keep class androidx.media3.exoplayer.rtsp.** { *; }

# Keep JavaScript Interface methods called by WebView bridges (STKiosk, STWidget, Youtube, etc.)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve line numbers and attributes for Play Console deobfuscation
-keepattributes SourceFile,LineNumberTable
-keepattributes *Annotation*
-keepattributes Signature
-keepattributes InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Gson / Data models
-keepclassmembers class * {
    @com.google.gson.annotations.SerializedName <fields>;
}
-keep,allowobfuscation class * {
    @com.google.gson.annotations.SerializedName <fields>;
}
-dontwarn com.google.gson.**

# Security crypto / Tink
-dontwarn com.google.crypto.tink.**

# Android Components & Admin
-keep public class * extends android.app.admin.DeviceAdminReceiver
