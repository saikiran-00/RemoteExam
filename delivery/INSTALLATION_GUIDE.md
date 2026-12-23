# RemoteExam — Installation Guide (Testing Build)

> **Note:** `RemoteExam-debug.apk` is a **debug testing build**, not a production-signed release APK.

## 1. Prerequisites
- Android phone (Android 8.0+ recommended) with **Unknown Sources / Install Unknown Apps** enabled.
- Laptop running the RemoteExam backend on the **same Wi-Fi network** (or a configured HTTPS backend).

## 2. Install & Connect
1. Transfer `RemoteExam-debug.apk` to your Android device and tap to install.
2. On your laptop, find your IPv4 address via `ipconfig` and start the backend (`cd backend; npm start`).
3. Allow TCP port `5000` on Private networks in Windows Defender Firewall.
4. Open **RemoteExam** on your phone, grant **Camera** (and **Microphone** if enabled) permissions when prompted, and log in.
