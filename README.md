Chapterly LMS

Live Demo: chapterly-1.ai.studio (LMS Dashboard: chaterlp-lms.ai.studio)

Chapterly LMS is an AI-powered Learning Management System that combines the structured organization of Google Classroom with the natural flow of watching YouTube. Built with Google AI Studio and the Gemini API, it transforms YouTube links, chapters, and transcripts into structured, trackable courses complete with a distraction-free study player, offline-first persistence, and built-in focus tools.

Features

AI Course Generation & Curriculum Editing

Gemini API Integration: Automatically generates structured courses and modules from YouTube links, chapter lists, transcripts, or manual inputs using a secure backend integration (GEMINI_API_KEY) with strict validation and no exposed client-side keys.

Custom Curriculum Editor: Edit, reorganize, and refine generated lessons and modules to match your learning pace.

Distraction-Free Study Experience

YouTube IFrame & Companion Study Mode: Watch lessons in an embedded player alongside a dedicated companion workspace.

Timestamped Notes: Capture and organize notes tied directly to specific moments in a video.

Focus Mode: Built-in Pomodoro timer paired with Web Audio soundscapes to help maintain deep focus during study sessions.

Progress Tracking & Analytics

LMS Dashboard: Tracks total courses, completed lessons, learning time, and daily study streaks.

Learning Analytics: Visualizes completion progress and study consistency over time.

Design, Themes & Storage

Material Design 3 Interface: Clean, responsive layout supporting desktop and mobile screens with four switchable themes.

Offline-First Storage & Cloud Sync: Combines local IndexedDB persistence with cloud synchronization so progress and notes remain accessible.

Authentication: Secure user login and profile-based workspace access.

Tech Stack & Architecture

AI Engine: Google Gemini API (backend-proxied via GEMINI_API_KEY)

Platform: Google AI Studio (https://chapterly-1.ai.studio/)

UI System: Material Design 3 with multi-theme switching

Media & Audio: YouTube IFrame API & Web Audio API (soundscapes)

Storage: IndexedDB (offline-first local cache) + Cloud Sync

Getting Started

Prerequisites

A valid Google Gemini API Key

Node.js (v18+) or your preferred local dev server (if running outside Google AI Studio)

Configuration

Set the following environment variable on your backend or hosting environment. Never expose this key in client-side code.

GEMINI_API_KEY=your_gemini_api_key_here


Local Setup

# Clone the repository
git clone https://github.com/<your-username>/chaterlpt.git
cd chaterlpt

# Install dependencies
npm install

# Run the development server
npm run dev


Contributing

Contributions, issues, and feature requests are welcome!

Fork the repository.

Create a feature branch: git checkout -b feature/your-feature-name

Commit your changes: git commit -m "Add your feature description"

Push to the branch: git push origin feature/your-feature-name

Open a Pull Request.

License

This project is open for learning and personal portfolio showcase. You can license it under the MIT License by adding a LICENSE file to the repository.
