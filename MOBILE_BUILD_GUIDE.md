# Chapterly Mobile & PWA Build Guide

Chapterly runs from a single codebase as both a desktop/mobile website and an installable app (PWA + Capacitor Android-ready).

---

## 1. Verify PWA Installability (Chrome, Android & iOS)

1. Build and serve over **HTTPS** (or `http://localhost:3000` locally):
   ```bash
   npm run build
   npm start
   ```
2. **Chrome / Edge (Desktop & Android)**:
   - Open DevTools → **Application** → **Manifest** and confirm:
     - `name` / `short_name`: `Chapterly`
     - `display`: `standalone`
     - `start_url`: `/`
     - Standard (`any`) and `maskable` PNG icons present at `192×192` and `512×512`.
   - Open **Application** → **Service Workers** and confirm `/sw.js` is **activated and running**.
   - Click the subtle **Install App** pill in the top bar, or go to **Settings → Application Info → Install Chapterly App**.
3. **iOS Safari**:
   - Open the site in Safari, tap **Share → Add to Home Screen** (or open **Settings → Application Info → Add to Home Screen** for the guided sheet).
   - Launch from the Home Screen and confirm it opens standalone with no Safari URL bar and respects the notch safe areas.

---

## 2. Add & Build Android with Capacitor

Run these commands from the project root:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
```

Then build the web bundle with your deployed backend URL and sync into Android Studio:

```bash
VITE_API_BASE_URL="https://your-deployed-chapterly-server.example.com" npm run build
npx cap sync android
npx cap open android
```

*(Optional)* To bind the Android hardware back button directly through Capacitor's App plugin in addition to the built-in History API guard, also install `@capacitor/app`:
```bash
npm install @capacitor/app
npx cap sync android
```

---

## 3. Configure `VITE_API_BASE_URL` Safely (No Exposed Keys)

- **Website deployment**: Leave `VITE_API_BASE_URL` empty in `.env`. Requests automatically use relative `/api/...` routes on the same origin.
- **Mobile app build (Capacitor)**: Set `VITE_API_BASE_URL` to your HTTPS Node/Express backend proxy URL when running `npm run build` before `npx cap sync android`.
- **Keep secrets server-side only**:
  - `GEMINI_API_KEY` (and optional `YOUTUBE_DATA_API_KEY`) live strictly on the Node/Express server environment — **never** prefix them with `VITE_` or include them in the frontend bundle.
  - If your mobile app hits a custom domain or non-localhost origin, add it to the server's comma-separated `ALLOWED_ORIGINS` env var. Capacitor's `https://localhost`, `http://localhost`, `capacitor://localhost`, and `ionic://localhost` origins are already permitted for `/api/*`.

---

## 4. Real-Device Verification Checklist

- [ ] **Offline local notes & courses**: Enable Airplane Mode, reload the app, confirm the app shell opens from `/sw.js`, the amber offline banner appears, and existing localStorage/Firestore-cached courses and rich-text notes remain viewable and editable.
- [ ] **Firebase Auth**: Enable **Email/Password** in Firebase Console → Authentication → Sign-in method (recommended for Android WebViews where Google sign-in pop-ups may be restricted). Verify sign-in/sign-up and cloud sync resume after reconnecting.
- [ ] **YouTube embeds & rotation**: Open a course lesson on a real phone, scroll while taking notes (confirm sticky 16:9 player + **Collapse Video** button), tap fullscreen, and rotate to landscape and back.
- [ ] **Ambient Web Audio**: Select Rain / Brown Noise / Warm Drone in the Learning Workspace. Confirm audio starts cleanly on tap, resumes on first user gesture if suspended, and shows the inline resume banner if paused while locked or backgrounded.
- [ ] **Hardware back button**: On Android, press Back with a modal, mobile drawer, focus mode, or course view open—confirm it closes the overlay/sub-view before exiting the app.
- [ ] **Safe areas & touch targets**: Check top bar below the notch/status bar, fixed bottom nav above the gesture pill (`< 768px`), and confirm no horizontal scroll or accidental overscroll bounce.
