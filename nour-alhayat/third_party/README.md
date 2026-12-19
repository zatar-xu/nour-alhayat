# Third-party native dependencies

JUCE is fetched on demand, not committed as a large vendor tree.

```bash
JUCE_VERSION=8.0.8 ./scripts/fetch-juce.sh
```

The version is pinned in the script. CI should additionally set `JUCE_SHA256` and fail if the archive digest differs. `third_party/JUCE/` is ignored because it is generated input.
