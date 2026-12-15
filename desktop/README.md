# Mia Studio for Windows

The same Mia Studio app in a window on your PC. The videos are made on your computer:
puppet shows with Mia & Arjun, faceless videos and clip edits, with free natural voices
(Microsoft neural voices in English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi,
Bengali, Gujarati and Urdu; the Windows voice is used when offline) and original music.

## First time

Double-click **setup.bat**. It installs what is needed and puts a **Mia Studio** shortcut on
your desktop and in the Start menu.

## Every day

Open **Mia Studio** from the desktop. Videos are saved in **Videos > Mia Studio**
(thumbnails in **Videos > Mia Studio > thumbnails**).

To post: open the video and press **YouTube** (or Instagram, Facebook, WhatsApp). The upload
page opens in your browser and the video is shown in File Explorer. Drag it in and paste the
title and description, which are already copied.

The program closes itself a few minutes after you close the window.

## For developers

- `server.py`: local server (127.0.0.1:8770) for the app files and the `/api/*` video maker.
- `mia/`: the video engine, a Skia port of the Android renderer (`modules/puppet-renderer`).
  Frames are drawn on all CPU cores and joined with ffmpeg.
- `app/`: the web build of the app. Rebuild after changing `src/`:
  `npx expo export --platform web --output-dir desktop/app`
