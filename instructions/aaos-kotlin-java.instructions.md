---
applyTo: "**/*.kt,**/*.java,**/*.kts,**/Android.bp,**/AndroidManifest.xml"
description: Shared Android Automotive Kotlin/Java rules applied to every chat request that touches these files.
---
# Android Automotive Kotlin/Java — shared rules

- Target: Android Automotive OS. Car data only through `Car` / `CarPropertyManager` (or the Car App Library for templated apps), never through reflection or hidden APIs from app code.
- Always check property support/availability and required `android.car.permission.*` before use; handle `SecurityException` and unavailable status.
- Respect driver distraction: observe `CarUxRestrictionsManager` for any UI used while driving.
- No binder, disk or network I/O on the main thread. Kotlin: structured coroutines with injected dispatchers. Java platform code: existing handler/executor, `@GuardedBy` for shared state.
- Unregister every Car API callback; handle car service disconnect/reconnect.
- Think about multi-user and multi-display for UI and services.
- Kotlin: no `!!`, prefer `val`, sealed UI state, `StateFlow` from ViewModels. Java: `@NonNull`/`@Nullable`, AOSP style, append-only AIDL.
- Keep changes minimal and matching the surrounding style; do not reformat untouched code.
- Logs: module TAG, no PII/VIN.
