# Model-backed audio workers

The API now exposes isolated worker jobs for `rnnoise`, `deepfilternet`,
`demucs`, and `onnx` under `/api/v1/audio-workers/jobs`. Each job is executed
in a Node worker thread and launches only the provider command configured by
the server environment. No model or executable is downloaded by the mobile
app.

Required command variables are intentionally explicit:

```env
RNNOISE_WORKER_COMMAND=/opt/audio/bin/rnnoise-worker
RNNOISE_WORKER_ARGS=["{input}","{output}"]
DEEPFILTERNET_WORKER_COMMAND=/opt/audio/bin/deepfilternet-worker
DEEPFILTERNET_WORKER_ARGS=["--input","{input}","--output","{output}","--model","{model}"]
DEMUCS_WORKER_COMMAND=/opt/audio/bin/demucs-worker
DEMUCS_WORKER_ARGS=["--input","{input}","--output","{output}","--model","{model}"]
ONNX_WORKER_COMMAND=/opt/audio/bin/onnx-audio-worker
ONNX_WORKER_ARGS=["--input","{input}","--output","{output}","--model","{model}"]
```

The pool constrains paths to the Railway media cache and never uses a shell,
which prevents command interpolation. Workers are separate from the realtime
JUCE callback because model inference has variable latency and must not cause
audio buffer underruns.
