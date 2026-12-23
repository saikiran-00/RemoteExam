# RemoteExam — APK Build Guide

## 1. Install Capacitor Packages (Run in `frontend/`)
```powershell
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli
```

## 2. Build Frontend & Sync Android
```powershell
cd frontend
npm run build
npx cap add android
npx cap sync android
```

## 3. Build Debug APK
```powershell
cd android
.\gradlew.bat assembleDebug
```
Output APK path: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.

## 4. Release APK Signing
1. Generate a keystore (`keytool -genkey -v -keystore remoteexam-release.keystore ...`).
2. Store keystore outside Git and configure `signingConfigs` in `android/app/build.gradle`.
3. Run `.\gradlew.bat assembleRelease`.
