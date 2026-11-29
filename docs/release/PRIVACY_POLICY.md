# Privacy Policy for Arrow Puzzle: Logic Escape

**Effective Date:** November 28, 2026  
**Last Updated:** November 28, 2026  
**Application Name:** Arrow Puzzle: Logic Escape  
**Package Identifier:** com.arrowpuzzlee.app  
**Developer:** Arrow Puzzle Studio (Independent Developer)  
**Contact Email:** [Your Contact Email or support@arrowpuzzle.app]  

---

## 1. Introduction & Overview

Welcome to **Arrow Puzzle: Logic Escape** ("the Game", "the Application", "we", "our", or "us"). We are committed to protecting your privacy and ensuring a transparent, secure gaming experience.

This Privacy Policy explains how our application handles user information. In short: **we do not collect, transmit, store, sell, or share any personal information or device identifiers**. The Game is designed from the ground up as an offline-first, privacy-respecting logic puzzle.

---

## 2. Information We Do NOT Collect

We do not collect any personal data or sensitive device information. Specifically:
- **No Personal Identifiers:** We do not collect names, email addresses, phone numbers, postal addresses, or user account credentials.
- **No Location Data:** We do not access, track, or record GPS, Wi-Fi, or cellular network location.
- **No Financial Data:** The application does not collect payment details, credit card numbers, or bank account information.
- **No Device Identifiers or Telemetry:** We do not harvest IMEI, Android ID, MAC address, advertising ID (GAID), or hardware serial numbers.
- **No Third-Party Analytics:** We do not use third-party analytics SDKs to track user behavior, screen visits, or app usage sessions.

---

## 3. Data Stored Locally on Your Device

To ensure your game state is saved between sessions, the application stores non-personal game data **locally on your device** using standard Android local app storage (`localStorage` and `SharedPreferences`):

- **Gameplay Progress:** Current level, completed puzzles, star ratings, and chapter unlock states.
- **Player Preferences:** Sound effects volume, haptic feedback toggle, color palette / high-contrast theme, and puzzle visual scale.
- **Local Reminder Settings:** Optional reminder time (hour and minute) if you choose to enable daily puzzle reminders.

**Important:** This data is stored strictly in your device's private app sandbox. It is never uploaded to any remote server or shared with any external party.

---

## 4. Device Permissions

The Game requests only the minimal permission necessary for optional device features:

### `android.permission.POST_NOTIFICATIONS` (Notification Permission)
- **Purpose:** Used exclusively to display optional local daily puzzle reminders scheduled by the user within the game settings.
- **Behavior:** Reminders are triggered purely on-device by Android’s local alarm system (`AlarmManager`). The application does not use cloud push notification services (such as Firebase Cloud Messaging) and does not generate or transmit push tokens.
- **Control:** You can choose to allow or deny this permission at any time in the app settings or via your device's Android System Settings. Denying this permission does not affect gameplay in any way.

---

## 5. Internet & Network Access

**Arrow Puzzle: Logic Escape does NOT request the Android `INTERNET` permission.**

- The game functions **100% offline**.
- The application makes zero network requests, connects to no servers, and transmits no background data packets.
- You can play the complete game without an active Wi-Fi or cellular data connection.

---

## 6. Third-Party Services, SDKs & Advertising

- **Zero Advertising SDKs:** The application does not include third-party advertising SDKs (e.g., AdMob, Unity Ads, AppLovin). You will not receive targeted or programmatic ads.
- **Zero Tracking SDKs:** We do not embed Facebook SDK, Google Analytics, Firebase Analytics, Flurry, or any behavioral tracking libraries.
- **No External Links:** The game contains no external web redirects or tracking cookies.

---

## 7. Children's Privacy (COPPA & GDPR-K Compliance)

We take children's privacy very seriously:
- **Arrow Puzzle: Logic Escape** is a family-friendly logic puzzle game suitable for players of all ages, including children under the age of 13.
- Because we do not collect any personal data from any user, we do not knowingly collect, store, or disclose personal information from children under 13 (or under 16 in the European Union) in compliance with the **Children's Online Privacy Protection Act (COPPA)** and the **General Data Protection Regulation (GDPR)**.
- If a parent or guardian believes their child has provided personal information, please contact us immediately, and we will take appropriate steps to verify and address the concern.

---

## 8. Data Retention, Control & Deletion

Since all game data resides strictly on your local device:
- **Full Player Control:** You retain complete control over your saved data at all times.
- **Resetting Data:** You can reset your progress anytime within the in-game settings.
- **Permanent Deletion:** You can permanently delete all locally stored game data at any time by:
  1. Going to your device's **Settings > Apps > Arrow Puzzle > Storage**.
  2. Tapping **Clear Data** or **Clear Storage**.
  3. Alternatively, uninstalling the application will automatically and permanently remove all local application data from your device.

---

## 9. Security

We are dedicated to safeguarding your game data. Because all application data is stored locally within the protected Android application sandbox (`allowBackup="false"` is enforced), other apps on your device cannot access or tamper with your game data.

---

## 10. Changes to This Privacy Policy

We may update this Privacy Policy from time to time to reflect game updates or changes to legal requirements. Any updates will be published with a revised "Last Updated" date on this page. We encourage you to review this Privacy Policy periodically.

---

## 11. Contact Us

If you have any questions, feedback, or concerns regarding this Privacy Policy or our privacy practices, please contact us at:

- **Developer:** Arrow Puzzle Studio
- **Email:** [Your Contact Email, e.g. support@arrowpuzzle.app]
- **Website / Store Page:** [Link to your Google Play Store listing or Google Site]
