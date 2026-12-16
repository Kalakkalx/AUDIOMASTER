# Field stereo editor

1. Extract the ZIP. Upload index.html, multitrack.js and export-worker.js together to the root of your GitHub repository. Commit to main.
2. In Settings → Pages, choose Deploy from a branch, main, / (root), then Save.
3. Open the published URL shown by GitHub after deployment.

Optional — upload your own JPEG as `image.jpg` beside index.html to replace the built-in listener. The Avatar picker also works for the current session.

Rotate your phone with auto-rotate enabled. Tap a track name to activate it. Use its menu to route the sound, then drag on the map during playback to record motion. Choose Select to mark a range, Scrub to seek or Scroll to pan a zoomed timeline. Save path stores automation for the active track. Keep your original media and export before closing the tab.

Media stays on the device. MP4 export loads @ffmpeg/core 0.12.10 from jsDelivr or unpkg (about 32 MB before compression). Browser codec support and available memory limit imports and exports. For long videos, keep all files together locally, install Python 3 and FFmpeg, and run `python start.py` to use native encoding. Open the printed URL including ?native=1.
