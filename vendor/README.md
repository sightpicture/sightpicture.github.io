# Libraries the Stages tab uses

Copies, so the app never depends on another site. They download the first time they're needed
and are then kept for offline use. If you replace one, bump `VENDOR` in `sw.js`.

| Folder | What | Version | License |
|---|---|---|---|
| `three/` | [three.js](https://threejs.org), draws the stage. Only the parts the app uses, bundled with `esbuild --bundle --minify --format=esm` | 0.188.0 | MIT |
| `tracking/` | [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision), finds your body in the camera picture | 1.5.0 | Apache 2.0 |
| `tracking/pose_landmarker_lite.task` | MediaPipe's [Pose Landmarker (lite)](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task) model | float16 | Apache 2.0 |
