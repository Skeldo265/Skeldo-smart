# Study Planner (React Native + Express + Gemini)

## 1. Backend
    cd backend && npm install
    cp .env.example .env     # put your GEMINI_API_KEY (https://aistudio.google.com/apikey)
    npm start                # http://0.0.0.0:3000  (check /health)

## 2. Mobile app
    cd mobile && npm install
    npx expo install --fix   # aligns package versions with your Expo SDK
    npx expo run:android     # or run:ios  (development build)

Phone and computer must be on the same Wi-Fi. In the app: Setup -> Server URL ->
http://<your-computer-LAN-IP>:3000  (Android emulator: http://10.0.2.2:3000).

Notifications: Android Expo Go no longer supports expo-notifications, so use the
development build above (or `eas build`). Reminders repeat weekly and work offline.

## Data
Everything (timetable classes, routines, goals, schedule) is stored on-device with
AsyncStorage. No accounts. Only the file/routines are sent to your own backend for AI.
