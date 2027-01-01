//! Provider adapters.
//!
//! "Connect any AI" is a promise about breadth, so this crate is deliberately
//! thin: three wire protocols (OpenAI-compatible chat completions, Anthropic
//! messages, Gemini generateContent) and a table of endpoints. There are no
//! vendor SDKs — every adapter speaks HTTP and SSE, which is also why the
//! streaming decoder is testable with nothing but strings.
//!
//! Two rules are encoded here:
//!
//! * **Ollama needs no key.** A local model is a first-class provider, not a
//!   degraded cloud one.
//! * **Unknown is not zero.** [`StreamEvent::Usage`] carries what the provider
//!   reported and nothing else; a stream that never reports usage produces no
//!   usage event, so a cost meter can say "unknown" instead of "$0.00".

#![forbid(unsafe_code)]

use serde_json::Value;

/// Every provider the apps can talk to out of the box.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ProviderId {
    /// OpenRouter — one key, one-click connect, hundreds of models.
    OpenRouter,
    /// OpenAI platform keys.
    OpenAi,
    /// Anthropic messages API.
    Anthropic,
    /// Google Generative Language API.
    Google,
    /// DeepSeek platform keys, OpenAI-compatible.
    DeepSeek,
    /// xAI, OpenAI-compatible.
    XAi,
    /// A model on this machine; no key, no network.
    Ollama,
    /// Any base URL the user pastes.
    Custom,
}

impl ProviderId {
    /// Stable identifier used in config files and the UI.
    #[must_use]
    pub const fn as_str(&self) -> &'static str {
        match self {
            ProviderId::OpenRouter => "openrouter",
            ProviderId::OpenAi => "openai",
            ProviderId::Anthropic => "anthropic",
            ProviderId::Google => "google",
            ProviderId::DeepSeek => "deepseek",
            ProviderId::XAi => "xai",
            ProviderId::Ollama => "ollama",
            ProviderId::Custom => "custom",
        }
    }

    /// Parse a stored identifier.
    #[must_use]
    pub fn from_name(value: &str) -> Option<Self> {
        PROVIDERS
            .iter()
            .find(|spec| spec.id.as_str() == value)
            .map(|spec| spec.id)
    }

    /// Every provider, in the order the picker shows them.
    #[must_use]
    pub const fn all() -> [ProviderId; 8] {
        [
            ProviderId::OpenRouter,
            ProviderId::OpenAi,
            ProviderId::Anthropic,
            ProviderId::Google,
            ProviderId::DeepSeek,
            ProviderId::XAi,
            ProviderId::Ollama,
            ProviderId::Custom,
        ]
    }
}

/// The wire protocol a provider speaks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Protocol {
    /// `POST /chat/completions`, `data: {"choices":[{"delta":…}]}`.
    OpenAiCompatible,
    /// `POST /v1/messages`, `event: content_block_delta`.
    AnthropicMessages,
    /// `POST /v1beta/models/{model}:streamGenerateContent?alt=sse`.
    Gemini,
}

/// How a key is presented.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AuthStyle {
    /// `Authorization: Bearer <key>`.
    Bearer,
    /// `x-api-key: <key>` plus `anthropic-version`.
    AnthropicKey,
    /// `x-goog-api-key: <key>`.
    GoogleKey,
    /// No credential at all.
    None,
}

/// One provider's static description.
#[derive(Clone, Copy, Debug)]
pub struct ProviderSpec {
    /// Which provider this is.
    pub id: ProviderId,
    /// Display name.
    pub label: &'static str,
    /// Base URL, without a trailing slash. Empty for [`ProviderId::Custom`].
    pub base_url: &'static str,
    /// Wire protocol.
    pub protocol: Protocol,
    /// How the credential travels.
    pub auth: AuthStyle,
    /// Whether a key is required. `false` only for a local model.
    pub requires_key: bool,
    /// One line the UI can print next to the key field.
    pub key_hint: &'static str,
}

/// The provider table. Adding a provider means adding a row here and a test.
pub const PROVIDERS: [ProviderSpec; 8] = [
    ProviderSpec {
        id: ProviderId::OpenRouter,
        label: "OpenRouter",
        base_url: "https://openrouter.ai/api/v1",
        protocol: Protocol::OpenAiCompatible,
        auth: AuthStyle::Bearer,
        requires_key: true,
        key_hint: "One-click connect opens OpenRouter in your browser — no key to paste.",
    },
    ProviderSpec {
        id: ProviderId::OpenAi,
        label: "OpenAI",
        base_url: "https://api.openai.com/v1",
        protocol: Protocol::OpenAiCompatible,
        auth: AuthStyle::Bearer,
        requires_key: true,
        key_hint: "Create a key at platform.openai.com/api-keys.",
    },
    ProviderSpec {
        id: ProviderId::Anthropic,
        label: "Anthropic",
        base_url: "https://api.anthropic.com/v1",
        protocol: Protocol::AnthropicMessages,
        auth: AuthStyle::AnthropicKey,
        requires_key: true,
        key_hint: "Create a key at console.anthropic.com.",
    },
    ProviderSpec {
        id: ProviderId::Google,
        label: "Google",
        base_url: "https://generativelanguage.googleapis.com/v1beta",
        protocol: Protocol::Gemini,
        auth: AuthStyle::GoogleKey,
        requires_key: true,
        key_hint: "Create a key in Google AI Studio.",
    },
    ProviderSpec {
        id: ProviderId::DeepSeek,
        label: "DeepSeek",
        base_url: "https://api.deepseek.com",
        protocol: Protocol::OpenAiCompatible,
        auth: AuthStyle::Bearer,
        requires_key: true,
        key_hint: "Create a key at platform.deepseek.com.",
    },
    ProviderSpec {
        id: ProviderId::XAi,
        label: "xAI",
        base_url: "https://api.x.ai/v1",
        protocol: Protocol::OpenAiCompatible,
        auth: AuthStyle::Bearer,
        requires_key: true,
        key_hint: "Create a key at console.x.ai.",
    },
    ProviderSpec {
        id: ProviderId::Ollama,
        label: "Ollama (this machine)",
        base_url: "http://127.0.0.1:11434/v1",
        protocol: Protocol::OpenAiCompatible,
        auth: AuthStyle::None,
        requires_key: false,
        key_hint: "Local model: nothing leaves this computer and no key is needed.",
    },
    ProviderSpec {
        id: ProviderId::Custom,
        label: "Any OpenAI-compatible URL",
        base_url: "",
        protocol: Protocol::OpenAiCompatible,
        auth: AuthStyle::Bearer,
        requires_key: false,
        key_hint: "Paste a base URL such as http://127.0.0.1:8080/v1, plus a key if it needs one.",
    },
];

/// Look up a provider.
#[must_use]
pub fn spec_for(id: ProviderId) -> &'static ProviderSpec {
    PROVIDERS
        .iter()
        .find(|spec| spec.id == id)
        .expect("every ProviderId has a row in PROVIDERS")
}

/// The streaming URL for `model` on `base_url`.
#[must_use]
pub fn chat_endpoint(spec: &ProviderSpec, base_url: &str, model: &str) -> String {
    let base = base_url.trim_end_matches('/');
    match spec.protocol {
        Protocol::OpenAiCompatible => format!("{base}/chat/completions"),
        Protocol::AnthropicMessages => format!("{base}/messages"),
        Protocol::Gemini => format!("{base}/models/{model}:streamGenerateContent?alt=sse"),
    }
}

/// Headers a request needs, as `(name, value)` pairs.
#[must_use]
pub fn headers(spec: &ProviderSpec, key: Option<&str>) -> Vec<(&'static str, String)> {
    let mut out = vec![("Content-Type", "application/json".to_string())];
    match (spec.auth, key) {
        (AuthStyle::Bearer, Some(key)) => {
            out.push(("Authorization", format!("Bearer {key}")));
        }
        (AuthStyle::AnthropicKey, Some(key)) => {
            out.push(("x-api-key", key.to_string()));
            out.push(("anthropic-version", ANTHROPIC_VERSION.to_string()));
        }
        (AuthStyle::GoogleKey, Some(key)) => {
            out.push(("x-goog-api-key", key.to_string()));
        }
        _ => {}
    }
    out
}

/// Pinned Anthropic API version. Bumping it is a deliberate change.
pub const ANTHROPIC_VERSION: &str = "2023-06-01";

/// One SSE frame: an optional `event:` name and its `data:` payload.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SseFrame {
    /// The `event:` field, when the server sent one (Anthropic does).
    pub event: Option<String>,
    /// The joined `data:` payload.
    pub data: String,
}

impl SseFrame {
    /// Whether this is the OpenAI end-of-stream marker.
    #[must_use]
    pub fn is_done(&self) -> bool {
        self.data.trim() == "[DONE]"
    }

    /// The payload parsed as JSON, when it is JSON.
    #[must_use]
    pub fn json(&self) -> Option<Value> {
        serde_json::from_str(&self.data).ok()
    }
}

/// An incremental SSE decoder.
///
/// Chunk boundaries are arbitrary — a `data:` line can be split across two TCP
/// reads — so the parser buffers until a blank line ends a frame.
#[derive(Debug, Default)]
pub struct SseParser {
    buffer: String,
}

impl SseParser {
    /// A fresh parser.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Feed decoded text; returns every frame completed by this chunk.
    pub fn feed(&mut self, chunk: &str) -> Vec<SseFrame> {
        self.buffer.push_str(chunk);
        let mut frames = Vec::new();
        loop {
            let boundary = self
                .buffer
                .find("\n\n")
                .or_else(|| self.buffer.find("\r\n\r\n"));
            let Some(index) = boundary else { break };
            let is_crlf = self.buffer.as_bytes().get(index) == Some(&b'\r');
            let block: String = self.buffer.drain(..index).collect();
            let skip = if is_crlf { 4 } else { 2 };
            self.buffer.drain(..skip.min(self.buffer.len()));
            if let Some(frame) = parse_frame(&block) {
                frames.push(frame);
            }
        }
        frames
    }

    /// Flush a final frame that arrived without a trailing blank line.
    pub fn finish(&mut self) -> Vec<SseFrame> {
        let leftover = std::mem::take(&mut self.buffer);
        parse_frame(&leftover).into_iter().collect()
    }

    /// True when nothing partial is buffered.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.buffer.is_empty()
    }
}

fn parse_frame(block: &str) -> Option<SseFrame> {
    let mut event = None;
    let mut data = String::new();
    let mut saw_field = false;
    for line in block.lines() {
        let line = line.trim_end_matches('\r');
        if line.is_empty() || line.starts_with(':') {
            continue;
        }
        if let Some(value) = line.strip_prefix("event:") {
            event = Some(value.trim().to_string());
            saw_field = true;
        } else if let Some(value) = line.strip_prefix("data:") {
            if !data.is_empty() {
                data.push('\n');
            }
            data.push_str(value.strip_prefix(' ').unwrap_or(value));
            saw_field = true;
        }
    }
    if !saw_field {
        return None;
    }
    Some(SseFrame { event, data })
}

/// One decoded thing the model did.
#[derive(Clone, Debug, PartialEq)]
pub enum StreamEvent {
    /// Visible assistant text.
    Text(String),
    /// Reasoning/thinking text a provider chose to expose.
    Reasoning(String),
    /// A tool call the model wants to run.
    ToolCall {
        /// Provider-assigned id, when present.
        id: Option<String>,
        /// Tool name.
        name: String,
        /// JSON arguments as a string; may arrive in fragments.
        arguments: String,
    },
    /// Token accounting as reported by the provider.
    Usage {
        /// Prompt tokens.
        input_tokens: u64,
        /// Completion tokens.
        output_tokens: u64,
    },
    /// The stream ended normally.
    Done,
    /// The provider reported an error mid-stream.
    Error(String),
}

/// Decode one frame for the given protocol.
#[must_use]
pub fn parse_event(protocol: Protocol, frame: &SseFrame) -> Vec<StreamEvent> {
    match protocol {
        Protocol::OpenAiCompatible => openai_events(frame),
        Protocol::AnthropicMessages => anthropic_events(frame),
        Protocol::Gemini => gemini_events(frame),
    }
}

fn openai_events(frame: &SseFrame) -> Vec<StreamEvent> {
    if frame.is_done() {
        return vec![StreamEvent::Done];
    }
    let Some(json) = frame.json() else {
        return Vec::new();
    };
    if let Some(error) = json.get("error") {
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("provider error");
        return vec![StreamEvent::Error(message.to_string())];
    }
    let mut events = Vec::new();
    if let Some(choice) = json.get("choices").and_then(|c| c.get(0)) {
        if let Some(delta) = choice.get("delta") {
            if let Some(text) = delta.get("content").and_then(Value::as_str) {
                if !text.is_empty() {
                    events.push(StreamEvent::Text(text.to_string()));
                }
            }
            if let Some(reasoning) = delta
                .get("reasoning_content")
                .or_else(|| delta.get("reasoning"))
                .and_then(Value::as_str)
            {
                if !reasoning.is_empty() {
                    events.push(StreamEvent::Reasoning(reasoning.to_string()));
                }
            }
            if let Some(calls) = delta.get("tool_calls").and_then(Value::as_array) {
                for call in calls {
                    let function = call.get("function");
                    events.push(StreamEvent::ToolCall {
                        id: call.get("id").and_then(Value::as_str).map(str::to_string),
                        name: function
                            .and_then(|f| f.get("name"))
                            .and_then(Value::as_str)
                            .unwrap_or_default()
                            .to_string(),
                        arguments: function
                            .and_then(|f| f.get("arguments"))
                            .and_then(Value::as_str)
                            .unwrap_or_default()
                            .to_string(),
                    });
                }
            }
        }
    }
    if let Some(usage) = json.get("usage") {
        if let (Some(input), Some(output)) = (
            usage.get("prompt_tokens").and_then(Value::as_u64),
            usage.get("completion_tokens").and_then(Value::as_u64),
        ) {
            events.push(StreamEvent::Usage {
                input_tokens: input,
                output_tokens: output,
            });
        }
    }
    events
}

fn anthropic_events(frame: &SseFrame) -> Vec<StreamEvent> {
    let Some(json) = frame.json() else {
        return Vec::new();
    };
    let kind = json
        .get("type")
        .and_then(Value::as_str)
        .or(frame.event.as_deref())
        .unwrap_or_default();
    match kind {
        "content_block_delta" => {
            let delta = json.get("delta");
            if let Some(text) = delta.and_then(|d| d.get("text")).and_then(Value::as_str) {
                return vec![StreamEvent::Text(text.to_string())];
            }
            if let Some(thinking) = delta
                .and_then(|d| d.get("thinking"))
                .and_then(Value::as_str)
            {
                return vec![StreamEvent::Reasoning(thinking.to_string())];
            }
            Vec::new()
        }
        "content_block_start" => {
            let block = json.get("content_block");
            if block.and_then(|b| b.get("type")).and_then(Value::as_str) == Some("tool_use") {
                return vec![StreamEvent::ToolCall {
                    id: block
                        .and_then(|b| b.get("id"))
                        .and_then(Value::as_str)
                        .map(str::to_string),
                    name: block
                        .and_then(|b| b.get("name"))
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_string(),
                    arguments: String::new(),
                }];
            }
            Vec::new()
        }
        "message_start" => {
            let input = json
                .get("message")
                .and_then(|m| m.get("usage"))
                .and_then(|u| u.get("input_tokens"))
                .and_then(Value::as_u64);
            input
                .map(|input_tokens| {
                    vec![StreamEvent::Usage {
                        input_tokens,
                        output_tokens: 0,
                    }]
                })
                .unwrap_or_default()
        }
        "message_delta" => {
            let output = json
                .get("usage")
                .and_then(|u| u.get("output_tokens"))
                .and_then(Value::as_u64);
            output
                .map(|output_tokens| {
                    vec![StreamEvent::Usage {
                        input_tokens: 0,
                        output_tokens,
                    }]
                })
                .unwrap_or_default()
        }
        "message_stop" => vec![StreamEvent::Done],
        "error" => {
            let message = json
                .get("error")
                .and_then(|e| e.get("message"))
                .and_then(Value::as_str)
                .unwrap_or("provider error");
            vec![StreamEvent::Error(message.to_string())]
        }
        _ => Vec::new(),
    }
}

fn gemini_events(frame: &SseFrame) -> Vec<StreamEvent> {
    let Some(json) = frame.json() else {
        return Vec::new();
    };
    let mut events = Vec::new();
    if let Some(parts) = json
        .get("candidates")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("content"))
        .and_then(|c| c.get("parts"))
        .and_then(Value::as_array)
    {
        for part in parts {
            if let Some(text) = part.get("text").and_then(Value::as_str) {
                if !text.is_empty() {
                    events.push(StreamEvent::Text(text.to_string()));
                }
            }
        }
    }
    if let Some(usage) = json.get("usageMetadata") {
        if let (Some(input), Some(output)) = (
            usage.get("promptTokenCount").and_then(Value::as_u64),
            usage.get("candidatesTokenCount").and_then(Value::as_u64),
        ) {
            events.push(StreamEvent::Usage {
                input_tokens: input,
                output_tokens: output,
            });
        }
    }
    events
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_required_provider_is_present_and_consistent() {
        assert_eq!(PROVIDERS.len(), 8);
        for id in ProviderId::all() {
            let spec = spec_for(id);
            assert_eq!(spec.id, id);
            assert!(!spec.label.is_empty());
            assert!(
                spec.key_hint.ends_with('.'),
                "{} hint is not a sentence",
                spec.label
            );
            if id == ProviderId::Ollama {
                assert!(!spec.requires_key);
                assert_eq!(spec.auth, AuthStyle::None);
                assert!(spec.base_url.starts_with("http://127.0.0.1"));
            }
            if id == ProviderId::Custom {
                assert!(spec.base_url.is_empty());
            }
            if spec.requires_key {
                assert!(!spec.key_hint.is_empty());
            }
            assert_eq!(ProviderId::from_name(spec.id.as_str()), Some(id));
        }
        assert_eq!(ProviderId::from_name("nope"), None);
    }

    #[test]
    fn endpoints_follow_each_protocol() {
        let openai = spec_for(ProviderId::OpenRouter);
        assert_eq!(
            chat_endpoint(openai, "https://openrouter.ai/api/v1/", "x/y"),
            "https://openrouter.ai/api/v1/chat/completions"
        );
        let anthropic = spec_for(ProviderId::Anthropic);
        assert_eq!(
            chat_endpoint(anthropic, anthropic.base_url, "claude-x"),
            "https://api.anthropic.com/v1/messages"
        );
        let gemini = spec_for(ProviderId::Google);
        assert_eq!(
            chat_endpoint(gemini, gemini.base_url, "gemini-3-pro"),
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro:streamGenerateContent?alt=sse"
        );
        let ollama = spec_for(ProviderId::Ollama);
        assert_eq!(
            chat_endpoint(ollama, ollama.base_url, "qwen3"),
            "http://127.0.0.1:11434/v1/chat/completions"
        );
    }

    #[test]
    fn credentials_travel_the_way_each_vendor_expects() {
        let bearer = headers(spec_for(ProviderId::OpenAi), Some("sk-test"));
        assert!(bearer.contains(&("Authorization", "Bearer sk-test".to_string())));
        let anthropic = headers(spec_for(ProviderId::Anthropic), Some("sk-ant"));
        assert!(anthropic.contains(&("x-api-key", "sk-ant".to_string())));
        assert!(anthropic.contains(&("anthropic-version", ANTHROPIC_VERSION.to_string())));
        let google = headers(spec_for(ProviderId::Google), Some("g-key"));
        assert!(google.contains(&("x-goog-api-key", "g-key".to_string())));
        let local = headers(spec_for(ProviderId::Ollama), None);
        assert_eq!(local.len(), 1, "a local model sends no credential");
        assert!(!format!("{local:?}")
            .to_lowercase()
            .contains("authorization"));
    }

    #[test]
    fn sse_frames_survive_arbitrary_chunk_boundaries() {
        let mut parser = SseParser::new();
        assert!(parser.feed("data: {\"a\":").is_empty());
        let frames = parser.feed("1}\n\ndata: [DONE]\n\n");
        assert_eq!(frames.len(), 2);
        assert_eq!(frames[0].data, "{\"a\":1}");
        assert!(frames[1].is_done());
        assert!(parser.is_empty());
    }

    #[test]
    fn crlf_and_comment_lines_are_handled() {
        let mut parser = SseParser::new();
        let frames = parser.feed(": keep-alive\r\n\r\nevent: ping\r\ndata: hi\r\n\r\n");
        assert_eq!(frames.len(), 1);
        assert_eq!(frames[0].event.as_deref(), Some("ping"));
        assert_eq!(frames[0].data, "hi");
    }

    #[test]
    fn multi_line_data_is_joined_and_a_tail_without_a_blank_line_flushes() {
        let mut parser = SseParser::new();
        let frames = parser.feed("data: line1\ndata: line2\n\n");
        assert_eq!(frames[0].data, "line1\nline2");
        assert!(parser.feed("data: tail").is_empty());
        assert_eq!(parser.finish()[0].data, "tail");
    }

    #[test]
    fn openai_deltas_tool_calls_and_usage_decode() {
        let mut parser = SseParser::new();
        let frames = parser.feed(concat!(
            "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"content\":\"lo\"}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"id\":\"c1\",\"function\":{\"name\":\"read_file\",\"arguments\":\"{\\\"path\\\"\"}}]}}]}\n\n",
            "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":12,\"completion_tokens\":7}}\n\n",
            "data: [DONE]\n\n"
        ));
        let events: Vec<StreamEvent> = frames
            .iter()
            .flat_map(|f| parse_event(Protocol::OpenAiCompatible, f))
            .collect();
        assert_eq!(events[0], StreamEvent::Text("Hel".into()));
        assert_eq!(events[1], StreamEvent::Text("lo".into()));
        assert!(matches!(
            &events[2],
            StreamEvent::ToolCall { id: Some(id), name, .. } if id == "c1" && name == "read_file"
        ));
        assert_eq!(
            events[3],
            StreamEvent::Usage {
                input_tokens: 12,
                output_tokens: 7
            }
        );
        assert_eq!(events[4], StreamEvent::Done);
    }

    #[test]
    fn a_stream_that_never_reports_usage_produces_no_usage_event() {
        let mut parser = SseParser::new();
        let frames = parser
            .feed("data: {\"choices\":[{\"delta\":{\"content\":\"x\"}}]}\n\ndata: [DONE]\n\n");
        let events: Vec<StreamEvent> = frames
            .iter()
            .flat_map(|f| parse_event(Protocol::OpenAiCompatible, f))
            .collect();
        assert!(!events
            .iter()
            .any(|e| matches!(e, StreamEvent::Usage { .. })));
        assert!(!events.iter().any(|e| matches!(e, StreamEvent::Error(_))));
    }

    #[test]
    fn a_mid_stream_provider_error_is_surfaced_not_swallowed() {
        let mut parser = SseParser::new();
        let frames = parser.feed("data: {\"error\":{\"message\":\"overloaded\"}}\n\n");
        let events = parse_event(Protocol::OpenAiCompatible, &frames[0]);
        assert_eq!(events, vec![StreamEvent::Error("overloaded".into())]);
    }

    #[test]
    fn anthropic_events_decode_by_type() {
        let cases = [
            (
                "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"Hi\"}}\n\n",
                StreamEvent::Text("Hi".into()),
            ),
            (
                "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":9}}}\n\n",
                StreamEvent::Usage { input_tokens: 9, output_tokens: 0 },
            ),
            (
                "event: message_delta\ndata: {\"type\":\"message_delta\",\"usage\":{\"output_tokens\":4}}\n\n",
                StreamEvent::Usage { input_tokens: 0, output_tokens: 4 },
            ),
            (
                "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n",
                StreamEvent::Done,
            ),
        ];
        for (raw, expected) in cases {
            let mut parser = SseParser::new();
            let frames = parser.feed(raw);
            let events = parse_event(Protocol::AnthropicMessages, &frames[0]);
            assert_eq!(events, vec![expected], "for {raw:?}");
        }
    }

    #[test]
    fn anthropic_tool_use_blocks_become_tool_calls() {
        let mut parser = SseParser::new();
        let frames = parser.feed(
            "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"content_block\":{\"type\":\"tool_use\",\"id\":\"toolu_1\",\"name\":\"grep\"}}\n\n",
        );
        assert_eq!(
            parse_event(Protocol::AnthropicMessages, &frames[0]),
            vec![StreamEvent::ToolCall {
                id: Some("toolu_1".into()),
                name: "grep".into(),
                arguments: String::new()
            }]
        );
    }

    #[test]
    fn gemini_candidates_and_usage_decode() {
        let mut parser = SseParser::new();
        let frames = parser.feed(
            "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"yo\"}]}}],\"usageMetadata\":{\"promptTokenCount\":3,\"candidatesTokenCount\":2}}\n\n",
        );
        let events = parse_event(Protocol::Gemini, &frames[0]);
        assert_eq!(events[0], StreamEvent::Text("yo".into()));
        assert_eq!(
            events[1],
            StreamEvent::Usage {
                input_tokens: 3,
                output_tokens: 2
            }
        );
    }

    #[test]
    fn junk_frames_yield_nothing_rather_than_panicking() {
        let mut parser = SseParser::new();
        let frames = parser.feed("data: not json\n\ndata: \n\n");
        for frame in &frames {
            assert!(
                parse_event(Protocol::OpenAiCompatible, frame).is_empty() || frame.data.is_empty()
            );
        }
        assert!(SseParser::new().finish().is_empty());
    }
}
