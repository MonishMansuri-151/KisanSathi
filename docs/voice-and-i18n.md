# KisanSathi – Phase 8: Multilingual & Voice Assistant Architecture

## 1. Supported Languages & Translation Architecture

KisanSathi uses `react-i18next` with feature-grouped JSON translation resources under `web/src/locales/`:

- `en` — English (`web/src/locales/en/translation.json`)
- `hi` — Hindi (`web/src/locales/hi/translation.json`)
- `raj` — Rajasthani in Devanagari script (`web/src/locales/raj/translation.json`)

### Persistence & Fallback
- User language preference is stored in Zustand (`useLanguageStore` in `web/src/stores/languageStore.ts`) and persisted to `localStorage` under `kisansathi:preferred_language`.
- Missing translation keys fall back cleanly to `en` (`fallbackLng: 'en'` in `web/src/i18n/index.ts`).
- When an authenticated user updates their profile preferences on the Dashboard (`PATCH /api/v1/users/me`), `useLanguageStore` stays synchronized.

### Translation Review Status
- **English (`en`)**: Complete UI baseline.
- **Hindi (`hi`)**: Simple farmer-oriented wording across navigation, auth, dashboard, Crop Doctor, diagnosis reports, treatments, marketplace, and voice controls.
- **Rajasthani (`raj`, Devanagari)**: **Provisional — requires native-speaker review**. All Rajasthani translations are structured in external JSON so agricultural/regional reviewers can refine phrasing without modifying application code.

---

## 2. Backend Speech-to-Text (`POST /api/v1/stt`)

### Provider Selection & Environment Variables
Configured solely through backend environment variables (never exposed via `VITE_*`):

```ini
STT_PROVIDER=groq
GROQ_API_KEY=
GROQ_STT_MODEL=whisper-large-v3-turbo
OPENAI_API_KEY=
OPENAI_STT_MODEL=whisper-1
STT_TIMEOUT_SECONDS=30
MAX_STT_AUDIO_BYTES=10485760
MAX_STT_DURATION_SECONDS=120
```

- `STT_PROVIDER=groq` (default): calls `https://api.groq.com/openai/v1/audio/transcriptions`.
- `STT_PROVIDER=openai`: calls `https://api.openai.com/v1/audio/transcriptions`.
- `WhisperSTTService` (`api/_app/services/stt_service.py`) maps `raj` -> Whisper ISO-639-1 hint `hi` so Devanagari transcription works accurately without rejecting unsupported language tags.
- If the active provider API key or model name is missing, `POST /api/v1/stt` returns HTTP `503` (`STT_NOT_CONFIGURED`).

### Privacy, Validation & In-Memory Processing
- Audio uploads are read in memory up to `MAX_STT_AUDIO_BYTES` + 1 byte and immediately forwarded to the provider via `httpx.AsyncClient` without persisting temporary audio files to disk or database.
- `validate_uploaded_audio` (`api/_app/services/audio_validator.py`) inspects magic-byte signatures (`WebM/EBML`, `OggS`, `RIFF/WAVE`, `fLaC`, `ftyp` M4A/MP4, `ID3`/MPEG MP3) rather than trusting file extensions.
- Rejects empty recordings (`400`), zero/excessive durations (`400`), oversized files (`413`), and spoofed/corrupted formats (`400`).
- Recorded audio and raw speech contents are never logged.

---

## 3. Frontend Voice Input (`VoiceInput.tsx`)

- **Explicit user control:** Recording starts only when the farmer clicks **Start Recording** and stops when they click **Stop Recording**. No background recording occurs.
- **Media tracks cleanup:** Microphone `MediaStream` tracks are stopped immediately upon stopping recording or unmounting.
- **Editable transcription:** Recognized text populates the Crop Doctor symptoms field (`<textarea>`), allowing the farmer to inspect and edit wording before submitting to `POST /api/v1/diagnoses`.
- **Browser Dictation Fallback:** When `SpeechRecognition` / `webkitSpeechRecognition` is supported, an optional secondary button provides client-side dictation clearly badged separately from server Whisper transcription.
- **Error Handling:** Handles `NotAllowedError` microphone denials, unsupported `MediaRecorder` / `SpeechRecognition`, empty blobs, timeouts, rate limits (`429`), and offers a one-click **Retry** without needing to re-record when a recording buffer already exists.

---

## 4. Browser Text-to-Speech (`TextToSpeech.tsx`)

- Uses browser `window.speechSynthesis` and `SpeechSynthesisUtterance` (no external paid TTS service receives private diagnosis records).
- Starts playback **only on user Play click**; supports Play, Pause, Resume, and Stop while keeping the full diagnosis text visible on screen.
- Formats human-readable sections (condition summary, affected crop, category, severity, visible symptoms, possible causes, organic/preventive notes, and disclaimer)—never raw JSON or database UUIDs.
- **Language & Voice Selection:**
  - `en`: prefers `en-IN` / `en*`.
  - `hi`: prefers `hi-IN` / `hi*`.
  - `raj`: checks for native `raj`/`mwr` browser voices; since mainstream browsers generally lack Rajasthani TTS voices, falls back to Hindi (`hi-IN`) and displays an explicit informational note stating that Hindi speech synthesis is used as a fallback.

---

## 5. Browser Compatibility Notes

- **MediaRecorder + WebM/Opus:** Supported in Chromium, Chrome Android, Firefox, and modern Edge; iOS Safari may produce `audio/mp4` (validated via `ftyp` magic bytes).
- **Web Speech API (`SpeechRecognition`):** Optional fallback mostly available in Chromium-based browsers; unavailable in Firefox/some mobile WebViews. Server Whisper (`MediaRecorder` -> `POST /api/v1/stt`) remains the primary workflow.
- **Web Speech Synthesis (`speechSynthesis`):** Voice availability (`hi-IN`, `en-IN`) depends on the user's operating system and browser voice packs.
