# TouchGraph

**Mathematics beyond sight.**

TouchGraph plays mathematical functions as sound. Trace a graph, explore with the keyboard, or press Play to hear it from left to right. Select Read point to hear the current coordinates and frequency. Intersecting Lines lets you listen to either line individually or both at once.

## Controls

Focus Graph position, then use Left or Right to move, Home or End to jump, and Space to play or pause. Escape stops the audio. Accessibility settings include voice narration, screen-reader coordinate announcements, contrast, text size, reduced motion and optional vibration.

## Run locally

Serve this directory with `python3 -m http.server 8000` and open `http://localhost:8000/`. The app uses plain HTML, CSS, JavaScript, SVG and Web Audio. It has no backend or external dependencies.

## GitHub Pages

Place the contents of this directory at the repository root. In **Settings → Pages**, choose **Deploy from a branch** and select **main / (root)**.

## Sound mapping

Each graph maps its displayed Y-axis minimum and maximum to 200 and 1200 Hz using linear interpolation. The same mapping is shared by graphs with the same Y-axis range. The waveform reads samples from the Web Audio analyser. The falling line in the intersection adds a quiet second harmonic so its timbre remains distinguishable.
