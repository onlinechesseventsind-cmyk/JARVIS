# JARVIS — free voice assistant for Windows

A local, 100% free desktop assistant (no API keys, no subscriptions).
It listens through Chrome's built-in speech recognition, answers with a Windows
text-to-speech voice, and controls **Brave** through the DevTools protocol.

## How it works

| Part | Technology | Cost |
| --- | --- | --- |
| Ears (speech → text) | Chrome's built-in Web Speech API | free |
| Mouth (text → speech) | Windows SAPI voices (`Microsoft David`) | free, offline |
| Hands (browser control) | Brave launched with a private profile + Playwright over CDP | free |
| Brain (commands) | Rule-based intent parser in `src/commands.js` | free |
| Messaging | WhatsApp Web inside the assistant's Brave profile (QR scan once) | free |

The assistant opens its own Brave window using the folder `data\brave-profile`,
so your normal Brave windows/profile are never touched. WhatsApp Web stays
logged in inside that profile after the first QR scan.

## Requirements

- Windows 10/11
- Node.js (already installed, v26)
- Google Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe` (for the mic UI —
  Brave blocks Chrome's free speech recognition service; typed commands work in any browser)
- Brave at `C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe`
- Internet connection for speech recognition / websites

## Start

Double-click **`start-jarvis.bat`** (or run `npm start`, then open <http://localhost:7777> in Chrome).

1. A small **J.A.R.V.I.S.** window opens in Chrome.
2. Click the glowing **orb** (or press anywhere on it). Chrome asks for microphone
   permission the first time → click **Allow**.
3. Say **“Hello Jarvis”** → it replies “Hello sir, how may I help you today?”
4. In the J.A.R.V.I.S. window, the **`Require "Jarvis" wake word`** checkbox controls the mic mode
   (your choice is remembered in the browser):
   - OFF (default): just speak commands — “Hello”, “Close YouTube”, “Open WhatsApp and …”.
   - ON: say “Jarvis, open YouTube and search lofi songs”. Bare greetings like “Hello” / “Hi”
     still work; other chatter is ignored.
5. You can also **type commands** in the input box at the bottom.

### First-time setup

- **WhatsApp**: say *“Jarvis, send a WhatsApp message to Mom saying I am coming”*.
  The assistant opens WhatsApp Web in its Brave window. Scan the QR code once with
  your phone (WhatsApp → Linked devices). Then repeat the command.
- **Optional faster sending**: put numbers in `config.json` → `"contacts"`:
  `"mom": "+919876543210"`. Sending then uses the direct chat URL.
- **Change voice**: `config.json` → `"tts": { "voice": "Microsoft Hazel Desktop", "rate": 1 }`.
  Installed voices here: *Microsoft David Desktop* (male, default), *Microsoft Hazel Desktop*, *Microsoft Zira Desktop*.

## Commands cheat-sheet

**Small talk / info**
- Hello / Hi / Good morning → “Hello sir, how may I help you today?”
- How are you · What can you do · What is the time · What is today's date · Thank you

**Websites & apps (Brave)**
- Open YouTube · Open WhatsApp · Open Gmail · Open ChatGPT · Open Google Maps · Open Instagram
- Open YouTube in a new tab · Open example.com · Open notepad / calculator / terminal / settings
- Open Brave (starts the assistant's Brave window)

**Search**
- Search for best laptops under 50000 · Google weather today
- Open YouTube and search lofi songs · Search lofi songs on YouTube
- Play shape of you · Play despacito on YouTube (opens first result and plays)
- Play first video · Play the first one (plays the top video from the YouTube results on screen)

**Tabs & window**
- Add a new tab · Add a tab and open YouTube · Close tab · Next tab · Previous tab
- Close YouTube · Close the Gmail tab · Close Google · Close chatgpt tab (closes that website's tab)
- Minimize the browser · Maximize the browser · Make the browser full screen · Exit full screen
- Close browser (closes only the assistant's Brave window)

**Page scrolling**
- Scroll down · Scroll up · Scroll little bit · Scroll down a lot · Page down · Page up
- Scroll to top · Scroll to bottom

**Video**
- Make the video full screen · Fullscreen it · Exit full screen
- Pause · Resume · Pause the video

**WhatsApp**
- Send a WhatsApp message to Rahul saying I will be late
- Send a message to Mom: I reached home
- WhatsApp Dad saying call me when you are free
- Send I am coming to Priya on WhatsApp

**System**
- Volume up · Volume down · Mute · Lock the computer
- Stop / Goodbye → JARVIS stops listening (click the orb to wake it again)

**Chaining** — join commands with “then”: *“Open YouTube then search for cooking videos”*.

## Files

```
D:\JARVIS
├── start-jarvis.bat     launcher (double-click): starts the server + opens the JARVIS window
├── start-server.bat     starts only the background server (used by start-jarvis.bat)
├── server.js            HTTP server + /api/command
├── config.json          paths, voice, sites, apps, contacts
├── public\index.html    JARVIS voice UI (orb, mic, chat log, text input)
├── src\commands.js      intent parser + reply logic
├── src\brave.js         Brave launch + CDP automation (tabs, sites, YouTube, windows)
├── src\whatsapp.js      WhatsApp Web automation
├── src\tts.js           Windows SAPI speech
├── src\system.js        apps, lock, volume
├── scripts\tts.ps1      PowerShell speech script
├── tests\               dev checks (parser, browser, UI, probe)
└── data\                runtime (Brave profile, server.log)
```

## Troubleshooting

- **“ignored (say jarvis first)”** — the wake-word checkbox is ticked: either start the command
  with “Jarvis” or untick the box. Check `stateLabel` says LISTENING and Chrome has mic
  permission (lock icon in address bar).
- **“Speaking” hints / network error** — Chrome's speech recognition needs internet.
- **Brave didn't start** — verify `bravePath` in `config.json`.
- **No sound** — check Windows volume and the `tts.voice` name in `config.json`.
- **Reset WhatsApp login** — close the assistant's Brave window, then delete
  `data\brave-profile` and scan the QR again.
- Server logs: `data\server.log`.
