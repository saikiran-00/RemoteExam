# RemoteExam — Android Setup Guide

## Audited Environment
- **Java JDK:** `23` (`Java HotSpot(TM) 64-Bit Server VM`)
- **Android SDK:** Present at `%LOCALAPPDATA%\Android\Sdk`
- **Capacitor Config:** `frontend/capacitor.config.json` (`appId: com.remoteexam.app`, `appName: RemoteExam`, `webDir: dist`)

## Required Environment Variables (Windows)
Set `ANDROID_HOME` and add `platform-tools` to `PATH` before running Gradle/ADB:
```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path += ";$env:ANDROID_HOME\platform-tools"
```

## Required Android Permissions (`AndroidManifest.xml`)
- `android.permission.INTERNET`
- `android.permission.CAMERA`
- `android.permission.RECORD_AUDIO` (only when audio monitoring is enabled)
