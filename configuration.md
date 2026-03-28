## Backward-Compatible ASR Strategy

The app should remain backward-compatible with the current **Web Speech API** flow while supporting configurable external ASR providers.

### Goal

Use **Web Speech API as the default ASR mode** for the existing browser-first experience, but allow the user to switch to a configured provider such as OpenAI Whisper, Azure Speech, Google Speech, Custom, or Mock.

This preserves the current UX and avoids breaking existing behavior.

---

## Recommended ASR Modes

The ASR layer should support two categories:

1. **Browser ASR**
   - Uses the browser's built-in **Web Speech API**
   - Default mode
   - No API key required
   - Best for quick setup and backward compatibility

2. **Provider ASR**
   - Uses the existing provider/adapters configuration system
   - Requires explicit user selection
   - Can use OpenAI, Azure, Google, Custom, Mock, etc.

---

## Recommended Rule

### Default behavior

If the user has **not explicitly selected an ASR provider**, the app should use:

```txt
Web Speech API
````

### Configured behavior

If the user selects a provider in configuration, the app should use that provider instead of Web Speech API.

### Safe fallback behavior

If the configured provider fails, the app may:

* show an error, or
* optionally fall back to Web Speech API if supported by the browser

Recommended order:

```txt
1. Explicitly selected ASR provider
2. Web Speech API
3. Mock ASR (optional dev fallback)
```

---

## Recommended Config Design

Add a clear distinction between:

* **default browser transcription**
* **external provider transcription**

### Suggested ASR config

```json
{
  "asr": {
    "mode": "browser",
    "provider": "web-speech",
    "apiKey": "",
    "endpoint": "",
    "model": "default",
    "language": "es",
    "parameters": {}
  }
}
```

### Meaning of fields

* `mode`

  * `"browser"` → use Web Speech API
  * `"provider"` → use adapter/factory provider flow

* `provider`

  * `"web-speech"` for browser-native transcription
  * `"openai"`, `"azure"`, `"google"`, `"custom"`, `"mock"`, etc. for provider mode

This keeps the config explicit and backward-compatible.

---

## Recommended Backward Compatibility Rules

Older stored configs may not include `mode` or may not know about `web-speech`.

To stay compatible:

### Rule 1

If `asr.mode` is missing, assume:

```json
{
  "mode": "browser"
}
```

### Rule 2

If `asr.provider` is missing, assume:

```json
{
  "provider": "web-speech"
}
```

### Rule 3

If an older config uses only provider-based fields, keep supporting it, but map it internally:

* if provider is present and not `web-speech`, use `mode = "provider"`
* otherwise use `mode = "browser"`

### Migration example

Old config:

```json
{
  "asr": {
    "provider": "z-ai",
    "apiKey": "",
    "endpoint": "builtin",
    "model": "default",
    "language": "es",
    "parameters": {}
  }
}
```

New normalized config:

```json
{
  "asr": {
    "mode": "provider",
    "provider": "z-ai",
    "apiKey": "",
    "endpoint": "builtin",
    "model": "default",
    "language": "es",
    "parameters": {}
  }
}
```

Old empty/default config becomes:

```json
{
  "asr": {
    "mode": "browser",
    "provider": "web-speech",
    "apiKey": "",
    "endpoint": "",
    "model": "default",
    "language": "es",
    "parameters": {}
  }
}
```

---

## Recommended UI for the Configuration Tab

In the ASR settings panel, add a first control called:

### Transcription Source

Options:

* **Browser (Web Speech API)** — recommended default
* **Provider** — use configured ASR adapter

If the user selects **Browser (Web Speech API)**:

* hide API key
* hide endpoint
* hide provider-specific model settings
* keep language visible if supported by the browser flow

If the user selects **Provider**:

* show provider dropdown
* show model dropdown
* show endpoint field
* show API key field
* show advanced parameters

### Example UI flow

#### ASR Source

* Browser (Web Speech API)
* Provider

#### If Provider is selected

* Provider: OpenAI / Azure / Google / Custom / Mock / etc.
* Model
* Endpoint
* API key
* Parameters

This keeps setup simple for current users and advanced for configurable users.

---

## Recommended Provider List

### Browser mode

* `web-speech`

### Provider mode

* `z-ai`
* `openai`
* `azure`
* `google`
* `custom`
* `mock`

These align with the project’s documented ASR provider architecture.

---

## Runtime Selection Logic

The transcription service should resolve the ASR engine at runtime.

### Recommended behavior

```ts
type ASRMode = "browser" | "provider"

type ASRConfig = {
  mode?: ASRMode
  provider?: string
  apiKey?: string
  endpoint?: string
  model?: string
  language?: string
  parameters?: Record<string, unknown>
}
```

### Normalization function

```ts
function normalizeASRConfig(raw?: Partial<ASRConfig>): ASRConfig {
  const provider = raw?.provider ?? "web-speech"

  const mode =
    raw?.mode ??
    (provider && provider !== "web-speech" ? "provider" : "browser")

  return {
    mode,
    provider,
    apiKey: raw?.apiKey ?? "",
    endpoint: raw?.endpoint ?? "",
    model: raw?.model ?? "default",
    language: raw?.language ?? "es",
    parameters: raw?.parameters ?? {}
  }
}
```

### Resolver function

```ts
function shouldUseBrowserASR(config: ASRConfig): boolean {
  return config.mode === "browser" || config.provider === "web-speech"
}
```

---

## Adapter Strategy

Keep the current adapter/factory system for provider ASR, but do not force Web Speech API into the same network-provider path unless you want a unified abstraction.

You have two good options.

### Option A — Recommended

Use a separate browser service for Web Speech API and use adapters only for external ASR providers.

```ts
async function transcribeAudio(input: {
  config: ASRConfig
  audioBlob?: Blob
  onPartial?: (text: string) => void
}): Promise<string> {
  const config = normalizeASRConfig(input.config)

  if (shouldUseBrowserASR(config)) {
    return browserSpeechTranscriber.start({
      language: config.language ?? "es",
      onPartial: input.onPartial
    })
  }

  const adapter = createASRAdapter(config)
  const audioBase64 = await blobToBase64(input.audioBlob!)
  return adapter.transcribe(audioBase64)
}
```

Why this is better:

* keeps old browser flow intact
* avoids pretending Web Speech API works like file-upload ASR
* simpler migration

### Option B

Wrap Web Speech API in a `WebSpeechASRAdapter`.

This gives a fully unified interface, but the browser speech flow is different enough that Option A is usually cleaner.

---

## Recommended Factory Update

If you want Web Speech API selectable in the same config model, include it explicitly.

```ts
function createASRAdapter(config: ASRConfig) {
  switch (config.provider) {
    case "web-speech":
      return new WebSpeechASRAdapter(config)
    case "z-ai":
      return new ZAIASRAdapter(config)
    case "openai":
      return new OpenAIWhisperAdapter(config)
    case "azure":
      return new AzureSpeechAdapter(config)
    case "google":
      return new GoogleSpeechAdapter(config)
    case "custom":
      return new CustomASRAdapter(config)
    case "mock":
      return new MockASRAdapter(config)
    default:
      throw new Error(`Unsupported ASR provider: ${config.provider}`)
  }
}
```

If you keep browser ASR outside the factory, then only call the factory when `mode === "provider"`.

---

## Recommended Persistence Format

Store the chosen ASR mode in localStorage together with the provider details.

```json
{
  "state": {
    "asr": {
      "mode": "browser",
      "provider": "web-speech",
      "apiKey": "",
      "endpoint": "",
      "model": "default",
      "language": "es",
      "parameters": {}
    },
    "llm": {
      "provider": "openai",
      "apiKey": "sk-...",
      "endpoint": "https://api.openai.com/v1/chat/completions",
      "model": "gpt-4o-mini",
      "parameters": {
        "temperature": 0.4,
        "maxTokens": 2048
      }
    }
  },
  "version": 1
}
```

### Versioning recommendation

Increment config version when introducing `mode`:

```json
{
  "version": 1
}
```

On load:

* read saved config
* normalize missing fields
* migrate older versions silently

---

## Browser Compatibility Notes

### Use Web Speech API when:

* the browser supports speech recognition
* the user selected browser mode
* no external ASR is needed

### Use provider ASR when:

* the user explicitly selects provider mode
* browser speech recognition is unavailable
* higher-quality or server-based transcription is required

### Recommended feature detection

```ts
function isWebSpeechSupported(): boolean {
  return Boolean(
    typeof window !== "undefined" &&
    ("webkitSpeechRecognition" in window || "SpeechRecognition" in window)
  )
}
```

### Recommended startup behavior

```ts
function getDefaultASRConfig(): ASRConfig {
  if (isWebSpeechSupported()) {
    return {
      mode: "browser",
      provider: "web-speech",
      apiKey: "",
      endpoint: "",
      model: "default",
      language: "es",
      parameters: {}
    }
  }

  return {
    mode: "provider",
    provider: "mock",
    apiKey: "",
    endpoint: "local",
    model: "mock",
    language: "es",
    parameters: {}
  }
}
```

---

## UX Recommendations

### In the ASR settings UI

Show a short description under each source:

* **Browser (Web Speech API)**
  Uses built-in browser speech recognition. Fastest setup. No API key required.

* **Provider**
  Uses an external transcription provider. Best when you need more control, reliability, or server-side processing.

### In the recorder UI

Display the active transcription engine:

```txt
ASR: Browser (Web Speech API)
```

or

```txt
ASR: OpenAI Whisper
```

This makes debugging and user expectations clearer.

---

## Error Handling Recommendations

### Browser mode errors

Show friendly messages for:

* microphone permission denied
* speech recognition unsupported
* no speech detected
* browser recognition stopped unexpectedly

### Provider mode errors

Show friendly messages for:

* missing API key
* invalid endpoint
* connection timeout
* provider request failure
* unsupported model

### Fallback recommendation

If browser mode is selected but unsupported:

* prompt the user to switch to Provider mode, or
* automatically suggest Mock/provider setup

---

## Recommended Final Rule Set

1. Keep **Web Speech API** as the default to preserve current behavior
2. Add `mode: "browser" | "provider"` to ASR config
3. Use `provider: "web-speech"` for explicit browser selection
4. Normalize older configs automatically
5. Only use provider adapters when the user selects provider mode
6. Keep LLM configuration independent from ASR selection

---

## Example Final Configs

### Default backward-compatible setup

```json
{
  "asr": {
    "mode": "browser",
    "provider": "web-speech",
    "apiKey": "",
    "endpoint": "",
    "model": "default",
    "language": "es",
    "parameters": {}
  }
}
```

### External ASR setup

```json
{
  "asr": {
    "mode": "provider",
    "provider": "openai",
    "apiKey": "sk-...",
    "endpoint": "https://api.openai.com/v1/audio/transcriptions",
    "model": "whisper-1",
    "language": "es",
    "parameters": {
      "temperature": 0,
      "responseFormat": "json"
    }
  }
}
```

### LLM remains separate

```json
{
  "llm": {
    "provider": "openai",
    "apiKey": "sk-...",
    "endpoint": "https://api.openai.com/v1/chat/completions",
    "model": "gpt-4o-mini",
    "parameters": {
      "temperature": 0.4,
      "maxTokens": 2048
    }
  }
}
```

---

## Summary

The cleanest backward-compatible solution is:

* **default to Web Speech API**
* add an explicit **ASR source mode**
* let users switch to **provider-based ASR** in config
* normalize older configs so nothing breaks
* keep the existing LLM reasoning configuration unchanged

This gives you a safe upgrade path without losing the current browser-based experience.
