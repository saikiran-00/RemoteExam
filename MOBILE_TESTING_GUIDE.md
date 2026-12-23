# RemoteExam — Multi-Device Mobile Testing Guide

1. Start the backend on your laptop (`cd backend; npm start`).
2. Start the frontend (`cd frontend; npm run dev`) or install the Capacitor APK on Android Phone 1 & Android Phone 2.
3. Log in as **Admin/Faculty** on the laptop and **Student** on the Android phones.
4. Verify:
   - Login & role-based routing.
   - Camera permission prompt & MediaPipe face detection.
   - Randomized liveness challenge.
   - Simultaneous exam attempts, answer saving, and submission.
   - Faculty Live Exam Control & Result Publication.
