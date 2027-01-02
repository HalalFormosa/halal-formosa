# 🇹🇼 Halal Formosa

[![Maintainer](https://img.shields.io/badge/Maintained%20by-Halal%20Formosa%20Team-orange.svg)](https://github.com/HalalFormosa)
[![Vue 3](https://img.shields.io/badge/Vue-3.x-emerald.svg)](https://vuejs.org/)
[![Ionic Framework](https://img.shields.io/badge/Ionic-Vue-blue.svg)](https://ionicframework.com/)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/License-PolyForm%20Noncommercial%201.0.0-blue.svg)](LICENSE)

**Halal Formosa** is a state-of-the-art hybrid mobile application engineered to empower the Muslim community and travelers in Taiwan. It offers a comprehensive digital companion to check food halal status, track daily missions, locate prayer times/mosques, and find verified Muslim-friendly establishments.

Built on a premium, immersive dark-themed design system using **Vue 3 (Setup)**, **Ionic Vue**, **Capacitor Native**, and **Supabase Backend Services**.

---

## 🌟 Core Features

### 1. 🔍 Intelligent Scan Suite
* **Barcode Scanner**: Instantly scans product barcodes to query the Supabase product registry and fetch halal statuses, certifications, and details.
* **OCR Ingredients Analyzer**: Scans and parses textual ingredient lists using advanced OCR to identify and flag doubtful (*Mushbooh*) or non-halal items.

### 2. 🗺️ Immersive Geo-Location & Maps
* **Interactive Maps**: Explores nearby verified restaurants, shops, and mosques.
* **Interactive Direction Routing**: Calculates real-time routes from your current coordinates.
* **Prayer Time Schedule**: Deterministic prayer time calculations dynamically adjusted to your geolocation using `praytime.js`.

### 3. 🏆 Leaderboard & Daily Missions
* **Daily Challenges**: Complete interactive daily activities (e.g. scanning products, checking places) to claim XP bonuses.
* **Gamified Leaderboard**: Tracks top contributors with dynamic levels, customized point thresholds, and interactive profiles.
* **Premium Client-Side Privacy**: If a contributor's profile is set to Private:
  * **To others**: They show up as fun, deterministically assigned single-word local aliases (e.g. *Boba*, *Mochi*, *Tofu*, *Taroko*, *Alishan*).
  * **To themselves**: The profile remains unmasked, showing their real name and avatar decorated with a clean `"Private"` information tag.

### 4. 📢 Bottom-Sheet Announcements
* **Rich HTML Popups**: Delivers beautiful in-app notifications and news updates via swipeable Ionic bottom-sheet modals supporting responsive images and rich-text contents.

### 5. 💎 Pro Memberships & Direct Support
* **RevenueCat Integration**: Enables digital subscription flows for premium members natively.
* **Boba Donations**: Supports direct integrations to buy a cup of Boba tea to support voluntary development.

### 6. 🔗 Symmetrical Social Hub
* Beautifully organized 2x2+1 grid integration on the profile screen connecting you directly to our community channels:
  * 📸 **Instagram**
  * 💬 **LINE Official**
  * 🎵 **TikTok**
  * 📘 **Facebook**
  * 🌐 **Official Website**

---

## 🛠️ Tech Stack & Services

* **Frontend Framework**: [Vue 3](https://vuejs.org/) (Composition API, `<script setup>`)
* **UI Ecosystem**: [Ionic Framework Vue](https://ionicframework.com/docs/vue)
* **Mobile Runtime**: [Capacitor](https://capacitorjs.com/) for compiler targeting iOS and Android builds
* **Backend Database & Authentication**: [Supabase Enterprise](https://supabase.com/)
* **Geolocation & Direction Engine**: Google Maps JavaScript API
* **Privacy Compliance**: iOS App Tracking Transparency (ATT) natively integrated
* **Anti-Abuse**: Invisible Google reCAPTCHA Enterprise verification on secure database writes

---

## 🚀 Easy Development Setup

New to the project? Follow this streamlined walkthrough to get your local environment running in minutes.

### 📋 Prerequisites
* **Node.js**: `v18.x` or higher (LTS recommended)
* **Ionic CLI**: Installed globally via `npm install -g @ionic/cli`

### 1️⃣ Clone the Repository
```bash
git clone https://github.com/rakharamadhana/halal-project.git
cd halal-project
```

### 2️⃣ Install Dependencies
```bash
npm install
```

### 3️⃣ Configure Environment Secrets
1. Duplicate the template file to initialize your local environment:
   ```bash
   cp .env.example .env
   ```
2. Open [.env](file:///c:/Users/User/halal-project/.env) and populate it with your development keys. Refer to the grouped sections in [.env.example](file:///c:/Users/User/halal-project/.env.example) for notes on Supabase endpoints, AdMob banner keys, and reCAPTCHA integrations.

### 4️⃣ Start the Dev Server
Launch the local Ionic hot-reloading dev server:
```bash
ionic serve
```
Your browser will automatically open to `http://localhost:8100` (or whichever port is assigned).

---

## 📦 Mobile Platform Builds

Compiling hybrid packages for mobile devices is fully automated:

> `ionic build` runs the `ionic:build` npm script, which builds without the legacy-browser chunks the website needs (the app's WebView never loads them). Build the website with `npm run build`; do not use that one for the apps, because it adds a second copy of all the code (about 2.7 MB of extra download). Without the Ionic CLI, run `npm run ionic:build` and then `npx cap sync ios` (or `android`).

### iOS (Xcode)
```bash
# 1. Compile web bundle
ionic build

# 2. Sync web assets to iOS workspace
ionic cap sync ios

# 3. Launch Xcode to compile & run on emulator/device
ionic cap open ios
```

### Android (Android Studio)
```bash
# 1. Compile web bundle
ionic build

# 2. Sync web assets to Android workspace
ionic cap sync android

# 3. Launch Android Studio to compile & run
ionic cap open android
```

---

## 🤝 Guide for Contributors

We love contributions! Follow these steps to submit clean code additions:

1. **Fork** the repository and create your feature branch: `git checkout -b feature/awesome-addition`.
2. Ensure your environmental configurations match [.env.example](file:///c:/Users/User/halal-project/.env.example).
3. Commit your changes: `git commit -m 'feat: add amazing new feature'`.
4. Push to your branch: `git push origin feature/awesome-addition`.
5. Open a **Pull Request** detailing what your changes accomplish.

---

## 📄 License
The source code is **source-available** under the
[PolyForm Noncommercial License 1.0.0](LICENSE). It is not open source.

* You can read, run, learn from, and modify the code for **noncommercial** purposes.
* You can contribute changes back. See [CONTRIBUTING.md](CONTRIBUTING.md).
* You **cannot** copy it, rebrand it, or use it in a commercial product or app-store listing.
* Earlier versions of this README incorrectly stated an MIT license. That was an error and
  never reflected the intended terms. Use of the code is governed by the LICENSE file.

**Trademarks:** "Halal Formosa", its logo, and related branding are trademarks of the project
owner and are not covered by the code license. See [NOTICE](NOTICE) and the
[trademark policy](TRADEMARKS.md). If you fork this project, you must rename it and remove our
logo and branding before you publish it. Projects built on this code are welcome: keep the
`LICENSE` and `NOTICE` files and say "Based on Halal Formosa" with a link to this repository.

**Official app:** the only official Halal Formosa apps are the ones listed on
[halalformosa.com](https://halalformosa.com). Any other app, website, or store listing that uses
the Halal Formosa name or logo is not ours. Please report it through the website.

Halal Formosa was founded on 25 July 2025 by Rakha Ramadhana (lead engineer) and Sherlis
Oktaviani. Since 27 January 2026 it has operated in partnership with YiQi Global Consulting
(藝啟文創行銷有限公司). Copyright holders are listed in [NOTICE](NOTICE). For commercial licensing,
contact the team through [halalformosa.com](https://halalformosa.com).

---

> **Maintained by the Halal Formosa team, in partnership with YiQi Global Consulting (藝啟文創行銷有限公司)** 🇹🇼  
> *Dedicated to empowering and supporting the Muslim community in Taiwan.*
