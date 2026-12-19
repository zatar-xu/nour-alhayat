# Security Audit

- Do not put cookies, tokens, or service credentials in the native engine or APK.
- Validate all numeric parameters, array lengths, preset versions, and file paths at the boundary.
- Restrict export/cache paths to app-owned storage.
- Treat downloaded media and preset files as untrusted input.
- Keep network resolution and authentication outside the real-time audio path.
- Produce no sensitive audio or credential data in logs.
