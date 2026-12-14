# Mia Studio

An Android app that turns a written idea into animated cartoon videos and uploads them to YouTube. All the tools it uses are free.

You type a title or idea, choose how many videos, how long and which format, and the app:

1. **Writes the stories.** It uses the Gemini API free tier, or a built-in offline writer if you have no key. Each video gets a different plot, with dialogue between characters.
2. **Draws the characters and animals.** Pictures come from the free Pollinations service, and the app removes their backgrounds on the phone. If that fails, it uses built-in cartoon animals: cat, dog, bunny, lion, elephant, owl, panda and more. You can also add your own pictures.
3. **Gives every character its own voice.** It uses Android text-to-speech on the phone, with a different pitch and speed for each character.
4. **Animates them in puppet style.** Characters walk in, hop, dance, run, fall, shake when angry, droop when sad and bounce while talking. There are 13 animated backgrounds and effects like confetti, rain, snow, hearts and bubbles.
5. **Adds original background music**, made in the app so there are no copyright claims. The music gets quieter under the voices.
6. **Encodes an MP4** on the phone: Shorts at 9:16 or long videos at 16:9, in 720p or 1080p, with subtitles.
7. **Uploads to your YouTube channel** with title, description, tags, visibility and the "made for kids" setting.

There is no server. Everything runs on the phone.

## Install

Download the APK from GitHub: **Actions → latest "Build Android APK" run → Artifacts → MiaStudio-apk**, or from **Releases** for tagged versions. Then install it on your phone. Android will ask you to allow installing from this source.

## Free keys

| What | Where | Needed? |
|---|---|---|
| Gemini API key (story writer) | https://aistudio.google.com/apikey | Optional. Without it, a simple offline writer is used |
| Pollinations token (pictures) | https://auth.pollinations.ai | Optional. Raises the free limits |
| YouTube upload | Google Cloud OAuth client (below) | Only for uploading from the app |

Enter the keys in the app under **Settings**. They are stored encrypted on the phone and never committed to Git.

### Setting up YouTube upload (one time, free)

1. Go to https://console.cloud.google.com, create a project, and enable **YouTube Data API v3**.
2. Under **OAuth consent screen**, choose External. Add yourself as a **Test user** and add the scope `https://www.googleapis.com/auth/youtube.upload`.
3. Under **Credentials → Create credentials → OAuth client ID → Android**, enter:
   - Package name: `com.manoj.miastudio`
   - SHA-1: the fingerprint of the key that signed your APK. For a local build, run `cd android && ./gradlew signingReport`. For CI builds, use the debug keystore SHA-1 printed by the same command in the workflow, or your own release key's SHA-1.
4. That's it: the app is matched by package name and SHA-1, so no client ID goes in the code.

The free YouTube API quota allows about 6 uploads per day.

## Develop

```bash
npm install
npx expo prebuild --platform android --clean
npx expo run:android          # dev build on a connected phone or emulator
cd android && ./gradlew assembleRelease   # release APK
npx tsc --noEmit              # type check
```

The project layout:

- `src/app/`: screens (Expo Router): home, create, video, settings
- `src/lib/`: story writer (Gemini and offline), picture pipeline, YouTube upload, storage
- `modules/puppet-renderer/`: native Kotlin module, the animation engine
  - `Renderer.kt` builds the timeline, voices, music mix and frames
  - `Stage.kt` draws backgrounds, character poses, effects and captions
  - `Encoder.kt` handles H.264 and AAC encoding into MP4 with MediaCodec and MediaMuxer
  - `Tts.kt` makes per-character voices, `Music.kt` makes the music, and `Imaging.kt` handles background removal and built-in animals

## About earning on YouTube

YouTube pays through the Partner Program, not per like. Its rules exclude **mass-produced or repetitive** content from monetization, and that is being enforced on AI-made kids' videos. Videos marked "made for kids" also earn less, because personalised ads are off. To give your channel the best chance:

- make every video different, with its own story;
- add your own voice-over, edits or ideas;
- upload as Private first, then check it before publishing.
