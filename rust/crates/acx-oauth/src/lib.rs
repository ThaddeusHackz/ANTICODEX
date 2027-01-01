//! OpenRouter one-click connect.
//!
//! There is no client registration and no client secret: the flow is PKCE only.
//! This crate owns the four steps that are easy to get wrong, and it owns them in
//! a form that can be tested without a network:
//!
//! 1. [`Pkce::generate`] — 32 random bytes, base64url, SHA-256 challenge, plus a
//!    `state` of our own (OpenRouter does not give us one);
//! 2. [`authorize_url`] — the browser URL, including `code_challenge_method=S256`,
//!    our `state`, an optional `key_label` and an optional credit limit;
//! 3. [`LoopbackListener`] — a listener on `127.0.0.1` that waits for
//!    `GET /callback?code=…&state=…`, refuses a mismatched state, and answers the
//!    browser with something a human can read;
//! 4. [`OpenRouterAuth::exchange`] — `POST /api/v1/auth/keys` with the code and
//!    verifier, returning a key that goes straight into `acx-secrets`.
//!
//! A code is single-use and dies after ten minutes ([`CODE_LIFETIME`]). A user key
//! cannot revoke itself, so "disconnect" means deleting our copy and sending the
//! user to the OpenRouter keys page ([`DISCONNECT_URL`]).

#![forbid(unsafe_code)]

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use rand::RngCore;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

/// Where the browser is sent to authorise.
pub const AUTHORIZE_URL: &str = "https://openrouter.ai/auth";
/// Where the code is exchanged for a key.
pub const EXCHANGE_URL: &str = "https://openrouter.ai/api/v1/auth/keys";
/// Where key metadata (label, usage, limits) is read from.
pub const KEY_INFO_URL: &str = "https://openrouter.ai/api/v1/key";
/// The page a user must visit to actually revoke a key.
pub const DISCONNECT_URL: &str = "https://openrouter.ai/settings/keys";
/// OpenRouter expires an authorisation code ten minutes after it is issued.
pub const CODE_LIFETIME: Duration = Duration::from_secs(600);
/// How long we wait for a human to finish in the browser before giving up.
pub const DEFAULT_CALLBACK_TIMEOUT: Duration = Duration::from_secs(300);
/// Path the browser is redirected to on our loopback listener.
pub const CALLBACK_PATH: &str = "/callback";

/// Everything that can go wrong connecting an OpenRouter account.
#[derive(Debug, thiserror::Error)]
pub enum OAuthError {
    /// No callback arrived before the deadline.
    #[error("the browser never came back within {0:?}")]
    Timeout(Duration),
    /// The browser returned `error=…` instead of a code.
    #[error("the browser answered with an error: {0}")]
    CallbackError(String),
    /// The `state` did not match the one we generated.
    #[error("the callback state does not match the one we sent (the request may have been tampered with)")]
    StateMismatch,
    /// The callback carried no `code`.
    #[error("the callback carried no code")]
    MissingCode,
    /// 403: the code or verifier was rejected, or the code expired.
    #[error("OpenRouter rejected the code or verifier (403) — it may have expired")]
    InvalidCodeOrVerifier,
    /// 400: the request shape was wrong.
    #[error("OpenRouter refused the request shape (400): {0}")]
    InvalidRequest(String),
    /// 405: the endpoint wants POST.
    #[error("OpenRouter expects POST on the token endpoint (405)")]
    MethodNotAllowed,
    /// Any other HTTP failure.
    #[error("OpenRouter exchange failed: {0}")]
    Exchange(String),
    /// The response was not the JSON we can use.
    #[error("the response was not usable: {0}")]
    BadResponse(String),
    /// The socket could not be bound, read or written.
    #[error("network: {0}")]
    Network(String),
    /// A URL could not be built.
    #[error("could not build the authorisation URL: {0}")]
    Url(String),
}

/// Result alias for the crate.
pub type Result<T> = std::result::Result<T, OAuthError>;

fn random_b64url(bytes: usize) -> String {
    let mut buffer = vec![0u8; bytes];
    rand::rngs::OsRng.fill_bytes(&mut buffer);
    URL_SAFE_NO_PAD.encode(&buffer)
}

/// S256 challenge for a verifier: base64url(SHA-256(ASCII(verifier))).
///
/// Verified against the RFC 7636 appendix B vector in the tests.
#[must_use]
pub fn challenge_for(verifier: &str) -> String {
    let digest = Sha256::digest(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(digest)
}

/// A PKCE pair plus the CSRF `state` OpenRouter does not generate for us.
#[derive(Clone, Debug)]
pub struct Pkce {
    verifier: Zeroizing<String>,
    challenge: String,
    state: String,
}

impl Pkce {
    /// A fresh verifier (32 random bytes → 43 base64url chars) and state.
    #[must_use]
    pub fn generate() -> Self {
        Self::from_verifier(&random_b64url(32))
    }

    /// Build from a known verifier, generating a new state. Used by tests and by
    /// a resumed flow that stored its verifier.
    #[must_use]
    pub fn from_verifier(verifier: &str) -> Self {
        Self {
            verifier: Zeroizing::new(verifier.to_string()),
            challenge: challenge_for(verifier),
            state: random_b64url(32),
        }
    }

    /// The secret half of the pair. Never logged, never rendered.
    #[must_use]
    pub fn verifier(&self) -> &str {
        &self.verifier
    }

    /// The S256 challenge sent to the browser.
    #[must_use]
    pub fn challenge(&self) -> &str {
        &self.challenge
    }

    /// The CSRF token echoed back in the callback.
    #[must_use]
    pub fn state(&self) -> &str {
        &self.state
    }
}

/// Optional knobs on the authorisation request.
#[derive(Clone, Debug, Default)]
pub struct AuthOptions {
    /// Label the key appears under in the OpenRouter dashboard.
    pub key_label: Option<String>,
    /// Credit limit in USD for the issued key.
    pub limit: Option<f64>,
}

/// Build the URL to open in the system browser.
pub fn authorize_url(pkce: &Pkce, callback_url: &str, options: &AuthOptions) -> Result<String> {
    if callback_url.is_empty() || !callback_url.starts_with("http://127.0.0.1") {
        return Err(OAuthError::Url(
            "the callback must be a loopback http://127.0.0.1 URL".to_string(),
        ));
    }
    let mut url = url::Url::parse(AUTHORIZE_URL).map_err(|e| OAuthError::Url(e.to_string()))?;
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("callback_url", callback_url);
        query.append_pair("code_challenge", pkce.challenge());
        query.append_pair("code_challenge_method", "S256");
        query.append_pair("state", pkce.state());
        if let Some(label) = &options.key_label {
            query.append_pair("key_label", label);
        }
        if let Some(limit) = options.limit {
            query.append_pair("limit", &format!("{limit:.2}"));
        }
    }
    Ok(url.to_string())
}

/// A successful callback.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Callback {
    /// The single-use authorisation code.
    pub code: String,
    /// The state we saw, when the caller wants to inspect it.
    pub state: Option<String>,
}

/// A loopback HTTP listener that waits for one OAuth callback.
pub struct LoopbackListener {
    listener: TcpListener,
}

impl LoopbackListener {
    /// Bind an ephemeral port on 127.0.0.1.
    pub fn bind() -> Result<Self> {
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .map_err(|e| OAuthError::Network(format!("could not listen on 127.0.0.1: {e}")))?;
        Ok(Self { listener })
    }

    /// The port the browser will call back on.
    pub fn port(&self) -> u16 {
        self.listener.local_addr().map(|a| a.port()).unwrap_or(0)
    }

    /// The exact `callback_url` to hand to OpenRouter.
    pub fn callback_url(&self) -> String {
        format!("http://127.0.0.1:{}{}", self.port(), CALLBACK_PATH)
    }

    /// Block until the callback arrives, the deadline passes, or the browser
    /// reports an error.
    ///
    /// Requests that are not our callback (a favicon probe, a stray prefetch) are
    /// answered and ignored rather than failing the flow.
    pub fn accept_code(&self, expected_state: &str, timeout: Duration) -> Result<Callback> {
        self.listener
            .set_nonblocking(true)
            .map_err(|e| OAuthError::Network(e.to_string()))?;
        let deadline = Instant::now() + timeout;
        while Instant::now() < deadline {
            match self.listener.accept() {
                Ok((stream, _peer)) => match handle_connection(stream, expected_state) {
                    Some(result) => return result,
                    None => continue,
                },
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(25));
                }
                Err(e) => return Err(OAuthError::Network(e.to_string())),
            }
        }
        Err(OAuthError::Timeout(timeout))
    }
}

fn handle_connection(mut stream: TcpStream, expected_state: &str) -> Option<Result<Callback>> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut buffer = Vec::with_capacity(1024);
    let mut chunk = [0u8; 512];
    loop {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                buffer.extend_from_slice(&chunk[..n]);
                if buffer.windows(4).any(|w| w == b"\r\n\r\n") || buffer.len() > 8192 {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    let request = String::from_utf8_lossy(&buffer);
    let mut parts = request
        .lines()
        .next()
        .unwrap_or_default()
        .split_whitespace();
    let method = parts.next().unwrap_or_default();
    let target = parts.next().unwrap_or_default();
    if method != "GET" || !target.starts_with(CALLBACK_PATH) {
        let _ = respond(&mut stream, 404, "Nothing here.", "Not the callback route.");
        return None;
    }
    let parsed = match url::Url::parse(&format!("http://127.0.0.1{target}")) {
        Ok(url) => url,
        Err(e) => return Some(Err(OAuthError::BadResponse(e.to_string()))),
    };
    let mut code: Option<String> = None;
    let mut state: Option<String> = None;
    let mut error: Option<String> = None;
    for (key, value) in parsed.query_pairs() {
        match key.as_ref() {
            "code" => code = Some(value.into_owned()),
            "state" => state = Some(value.into_owned()),
            "error" | "error_description" => error = Some(value.into_owned()),
            _ => {}
        }
    }
    if let Some(error) = error {
        let _ = respond(&mut stream, 400, "OpenRouter said no.", &error);
        return Some(Err(OAuthError::CallbackError(error)));
    }
    match state.as_deref() {
        Some(seen) if seen == expected_state => {}
        _ => {
            let _ = respond(
                &mut stream,
                400,
                "That callback did not match.",
                "The state parameter was missing or wrong, so nothing was stored.",
            );
            return Some(Err(OAuthError::StateMismatch));
        }
    }
    match code {
        Some(code) if !code.is_empty() => {
            let _ = respond(
                &mut stream,
                200,
                "Connected.",
                "ANTICODEX has the key. You can close this tab and go back to the app.",
            );
            Some(Ok(Callback { code, state }))
        }
        _ => {
            let _ = respond(
                &mut stream,
                400,
                "No code.",
                "The callback carried no code.",
            );
            Some(Err(OAuthError::MissingCode))
        }
    }
}

fn respond(stream: &mut TcpStream, status: u16, title: &str, body: &str) -> std::io::Result<()> {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        _ => "Not Found",
    };
    let html = format!(
        "<!doctype html><meta charset=\"utf-8\"><title>{title}</title>\
         <body style=\"font:16px/1.5 -apple-system,Segoe UI,sans-serif;background:#0b0b0c;color:#e8e8ea;\
         display:grid;place-items:center;height:100vh;margin:0\"><main style=\"max-width:32rem;padding:2rem\">\
         <h1 style=\"font-size:1.5rem;margin:0 0 .75rem\">{title}</h1>\
         <p style=\"opacity:.75;margin:0\">{body}</p></main>"
    );
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        html.len(),
        html
    );
    stream.write_all(response.as_bytes())?;
    stream.flush()
}

/// One HTTP exchange, as data. The transport is injectable so the whole flow can
/// be tested without a socket, a mock server, or the network.
#[derive(Clone, Debug)]
pub struct HttpResponse {
    /// HTTP status code.
    pub status: u16,
    /// Parsed JSON body, or `Null` when the body was empty or not JSON.
    pub body: Value,
}

/// The tiny slice of HTTP this crate needs.
pub trait Transport {
    /// POST a JSON body and return the response.
    fn post_json(&self, url: &str, body: &Value) -> Result<HttpResponse>;
    /// GET with a bearer token and return the response.
    fn get_json(&self, url: &str, bearer: &str) -> Result<HttpResponse>;
}

/// A key issued by OpenRouter, ready to hand to `acx-secrets`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct IssuedKey {
    /// The API key. Zeroized when dropped.
    pub key: Zeroizing<String>,
    /// Any `label` the response echoed back.
    pub label: Option<String>,
}

/// What OpenRouter knows about a key.
#[derive(Clone, Debug, PartialEq)]
pub struct KeyInfo {
    /// Dashboard label, when set.
    pub label: Option<String>,
    /// Credits spent so far, in USD.
    pub usage: f64,
    /// Credit limit in USD, when one was set.
    pub limit: Option<f64>,
    /// Credits left, when a limit was set.
    pub limit_remaining: Option<f64>,
    /// Whether this key is on the free tier.
    pub is_free_tier: bool,
}

/// The exchange client.
pub struct OpenRouterAuth<T: Transport> {
    transport: T,
}

impl<T: Transport> OpenRouterAuth<T> {
    /// Wrap a transport.
    pub fn new(transport: T) -> Self {
        Self { transport }
    }

    /// The body sent to [`EXCHANGE_URL`]. Public so it can be asserted on.
    #[must_use]
    pub fn exchange_body(code: &str, verifier: &str) -> Value {
        json!({
            "code": code,
            "code_verifier": verifier,
            "code_challenge_method": "S256"
        })
    }

    /// Swap an authorisation code for an API key.
    pub fn exchange(&self, code: &str, pkce: &Pkce) -> Result<IssuedKey> {
        if code.is_empty() {
            return Err(OAuthError::MissingCode);
        }
        let body = Self::exchange_body(code, pkce.verifier());
        let response = self.transport.post_json(EXCHANGE_URL, &body)?;
        match response.status {
            200..=299 => {
                let key = response
                    .body
                    .get("key")
                    .and_then(Value::as_str)
                    .filter(|k| !k.trim().is_empty())
                    .ok_or_else(|| {
                        OAuthError::BadResponse("the response had no `key` field".to_string())
                    })?;
                Ok(IssuedKey {
                    key: Zeroizing::new(key.to_string()),
                    label: response
                        .body
                        .get("label")
                        .and_then(Value::as_str)
                        .map(str::to_string),
                })
            }
            400 => Err(OAuthError::InvalidRequest(error_message(&response.body))),
            403 => Err(OAuthError::InvalidCodeOrVerifier),
            405 => Err(OAuthError::MethodNotAllowed),
            other => Err(OAuthError::Exchange(format!(
                "HTTP {other}: {}",
                error_message(&response.body)
            ))),
        }
    }

    /// Read the label, usage and limits for a key we already hold.
    pub fn key_info(&self, key: &str) -> Result<KeyInfo> {
        let response = self.transport.get_json(KEY_INFO_URL, key)?;
        match response.status {
            200..=299 => parse_key_info(&response.body),
            401 | 403 => Err(OAuthError::Exchange(
                "the key was rejected; it may have been revoked in the dashboard".to_string(),
            )),
            other => Err(OAuthError::Exchange(format!("HTTP {other}"))),
        }
    }
}

fn error_message(body: &Value) -> String {
    body.get("error")
        .and_then(|e| {
            e.get("message")
                .and_then(Value::as_str)
                .or_else(|| e.as_str())
        })
        .map(str::to_string)
        .unwrap_or_else(|| "no message".to_string())
}

/// Parse `GET /api/v1/key`: `{"data": {"label": …, "usage": …, "limit": …}}`.
pub fn parse_key_info(body: &Value) -> Result<KeyInfo> {
    let data = body
        .get("data")
        .ok_or_else(|| OAuthError::BadResponse("no `data` object".to_string()))?;
    Ok(KeyInfo {
        label: data
            .get("label")
            .and_then(Value::as_str)
            .map(str::to_string),
        usage: data.get("usage").and_then(Value::as_f64).unwrap_or(0.0),
        limit: data.get("limit").and_then(Value::as_f64),
        limit_remaining: data.get("limit_remaining").and_then(Value::as_f64),
        is_free_tier: data
            .get("is_free_tier")
            .and_then(Value::as_bool)
            .unwrap_or(false),
    })
}

#[cfg(feature = "http")]
mod ureq_transport {
    use super::{HttpResponse, OAuthError, Result, Transport};
    use serde_json::Value;

    /// Real transport: `ureq` with rustls, no vendor SDK.
    #[derive(Clone, Copy, Debug, Default)]
    pub struct UreqTransport;

    fn read(response: ureq::Response) -> HttpResponse {
        let status = response.status();
        let body: Value = response.into_json().unwrap_or(Value::Null);
        HttpResponse { status, body }
    }

    impl Transport for UreqTransport {
        fn post_json(&self, url: &str, body: &Value) -> Result<HttpResponse> {
            match ureq::post(url)
                .set("Content-Type", "application/json")
                .set("Accept", "application/json")
                .send_json(body.clone())
            {
                Ok(response) => Ok(read(response)),
                Err(ureq::Error::Status(_, response)) => Ok(read(response)),
                Err(e) => Err(OAuthError::Network(e.to_string())),
            }
        }

        fn get_json(&self, url: &str, bearer: &str) -> Result<HttpResponse> {
            match ureq::get(url)
                .set("Accept", "application/json")
                .set("Authorization", &format!("Bearer {bearer}"))
                .call()
            {
                Ok(response) => Ok(read(response)),
                Err(ureq::Error::Status(_, response)) => Ok(read(response)),
                Err(e) => Err(OAuthError::Network(e.to_string())),
            }
        }
    }
}

#[cfg(feature = "http")]
pub use ureq_transport::UreqTransport;

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::net::TcpStream;

    struct FakeTransport {
        replies: RefCell<Vec<HttpResponse>>,
        seen: RefCell<Vec<(String, Value)>>,
    }

    impl FakeTransport {
        fn new(replies: Vec<HttpResponse>) -> Self {
            Self {
                replies: RefCell::new(replies),
                seen: RefCell::new(Vec::new()),
            }
        }
    }

    impl Transport for FakeTransport {
        fn post_json(&self, url: &str, body: &Value) -> Result<HttpResponse> {
            self.seen.borrow_mut().push((url.to_string(), body.clone()));
            Ok(self.replies.borrow_mut().remove(0))
        }

        fn get_json(&self, url: &str, bearer: &str) -> Result<HttpResponse> {
            self.seen
                .borrow_mut()
                .push((url.to_string(), json!({ "bearer": bearer })));
            Ok(self.replies.borrow_mut().remove(0))
        }
    }

    #[test]
    fn the_rfc7636_vector_holds() {
        // RFC 7636 appendix B.
        assert_eq!(
            challenge_for("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn every_connect_gets_fresh_secrets() {
        let a = Pkce::generate();
        let b = Pkce::generate();
        assert_ne!(a.verifier(), b.verifier());
        assert_ne!(a.state(), b.state());
        assert_eq!(a.verifier().len(), 43, "32 bytes base64url is 43 chars");
        assert_eq!(&a.challenge(), &challenge_for(a.verifier()));
        assert!(!a.verifier().contains('=') && !a.verifier().contains('+'));
        assert!(!a.challenge().contains('='));
    }

    #[test]
    fn the_authorize_url_carries_the_pkce_contract() {
        let pkce = Pkce::from_verifier("a-verifier-of-at-least-43-characters-0123456789");
        let url = authorize_url(
            &pkce,
            "http://127.0.0.1:43210/callback",
            &AuthOptions {
                key_label: Some("ANTICODEX Harness".into()),
                limit: Some(12.5),
            },
        )
        .unwrap();
        assert!(url.starts_with("https://openrouter.ai/auth?"));
        for needle in [
            "callback_url=http%3A%2F%2F127.0.0.1%3A43210%2Fcallback",
            "code_challenge_method=S256",
            "code_challenge=",
            "state=",
            "key_label=ANTICODEX+Harness",
            "limit=12.50",
        ] {
            assert!(url.contains(needle), "missing {needle} in {url}");
        }
        assert!(
            !url.contains("client_id"),
            "PKCE flow has no client registration"
        );
    }

    #[test]
    fn optional_parameters_stay_out_when_unset() {
        let pkce = Pkce::generate();
        let url = authorize_url(
            &pkce,
            "http://127.0.0.1:1/callback",
            &AuthOptions::default(),
        )
        .unwrap();
        assert!(!url.contains("key_label"));
        assert!(!url.contains("limit="));
    }

    #[test]
    fn a_non_loopback_callback_is_refused() {
        let pkce = Pkce::generate();
        let err = authorize_url(
            &pkce,
            "https://evil.example/callback",
            &AuthOptions::default(),
        )
        .unwrap_err();
        assert!(matches!(err, OAuthError::Url(_)));
        assert!(authorize_url(&pkce, "", &AuthOptions::default()).is_err());
    }

    #[test]
    fn the_listener_hands_back_the_code_and_checks_the_state() {
        let listener = LoopbackListener::bind().unwrap();
        let pkce = Pkce::generate();
        let callback = listener.callback_url();
        assert!(callback.starts_with("http://127.0.0.1:"));
        let target = format!("{CALLBACK_PATH}?code=code-123&state={}", pkce.state());
        let port = listener.port();
        let state = pkce.state().to_string();
        // Drive the request from another thread so accept_code has something to eat.
        let driver = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(80));
            let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
            let request = format!(
                "GET {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
            );
            stream.write_all(request.as_bytes()).unwrap();
            let mut response = String::new();
            stream.read_to_string(&mut response).unwrap();
            response
        });
        let result = listener
            .accept_code(&state, Duration::from_secs(5))
            .unwrap();
        assert_eq!(result.code, "code-123");
        assert_eq!(result.state.as_deref(), Some(state.as_str()));
        let response = driver.join().unwrap();
        assert!(
            response.starts_with("HTTP/1.1 200"),
            "browser saw {response}"
        );
        assert!(response.contains("You can close this tab"));
    }

    #[test]
    fn a_mismatched_state_is_refused() {
        let listener = LoopbackListener::bind().unwrap();
        let port = listener.port();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(60));
            let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
            let request = format!(
                "GET {CALLBACK_PATH}?code=c&state=attacker HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(request.as_bytes());
        });
        let err = listener
            .accept_code("the-real-state", Duration::from_secs(5))
            .unwrap_err();
        assert!(matches!(err, OAuthError::StateMismatch));
    }

    #[test]
    fn a_callback_without_a_code_is_refused() {
        let listener = LoopbackListener::bind().unwrap();
        let port = listener.port();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(60));
            let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
            let request = format!(
                "GET {CALLBACK_PATH}?state=s HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(request.as_bytes());
        });
        let err = listener
            .accept_code("s", Duration::from_secs(5))
            .unwrap_err();
        assert!(matches!(err, OAuthError::MissingCode));
    }

    #[test]
    fn a_browser_error_is_reported_as_one() {
        let listener = LoopbackListener::bind().unwrap();
        let port = listener.port();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(60));
            let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
            let request = format!(
                "GET {CALLBACK_PATH}?error=access_denied&error_description=nope HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(request.as_bytes());
        });
        let err = listener
            .accept_code("s", Duration::from_secs(5))
            .unwrap_err();
        assert!(matches!(err, OAuthError::CallbackError(_)));
    }

    #[test]
    fn a_silent_browser_times_out_instead_of_hanging() {
        let listener = LoopbackListener::bind().unwrap();
        let err = listener
            .accept_code("state", Duration::from_millis(120))
            .unwrap_err();
        assert!(matches!(err, OAuthError::Timeout(_)));
    }

    #[test]
    fn the_exchange_posts_the_documented_body() {
        let transport = FakeTransport::new(vec![HttpResponse {
            status: 200,
            body: json!({ "key": "sk-or-v1-abcdef", "label": "ANTICODEX" }),
        }]);
        let client = OpenRouterAuth::new(transport);
        let pkce = Pkce::from_verifier("verifier-0123456789-0123456789-0123456789");
        let issued = client.exchange("the-code", &pkce).unwrap();
        assert_eq!(issued.key.as_str(), "sk-or-v1-abcdef");
        assert_eq!(issued.label.as_deref(), Some("ANTICODEX"));
        let seen = client.transport.seen.borrow();
        assert_eq!(seen[0].0, EXCHANGE_URL);
        assert_eq!(seen[0].1["code"], "the-code");
        assert_eq!(seen[0].1["code_verifier"], pkce.verifier());
        assert_eq!(seen[0].1["code_challenge_method"], "S256");
    }

    #[test]
    fn every_documented_failure_status_maps_to_a_named_error() {
        let cases = [
            (400, OAuthError::InvalidRequest(String::new())),
            (403, OAuthError::InvalidCodeOrVerifier),
            (405, OAuthError::MethodNotAllowed),
        ];
        for (status, expected) in cases {
            let transport = FakeTransport::new(vec![HttpResponse {
                status,
                body: json!({ "error": { "message": "bad" } }),
            }]);
            let client = OpenRouterAuth::new(transport);
            let pkce = Pkce::generate();
            match (client.exchange("c", &pkce), expected) {
                (Err(OAuthError::InvalidRequest(msg)), OAuthError::InvalidRequest(_)) => {
                    assert_eq!(msg, "bad");
                }
                (Err(OAuthError::InvalidCodeOrVerifier), OAuthError::InvalidCodeOrVerifier) => {}
                (Err(OAuthError::MethodNotAllowed), OAuthError::MethodNotAllowed) => {}
                (other, _) => panic!("status {status} mapped to {other:?}"),
            }
        }
    }

    #[test]
    fn a_200_without_a_key_is_not_success() {
        let transport = FakeTransport::new(vec![HttpResponse {
            status: 200,
            body: json!({}),
        }]);
        let client = OpenRouterAuth::new(transport);
        let err = client.exchange("c", &Pkce::generate()).unwrap_err();
        assert!(matches!(err, OAuthError::BadResponse(_)));
        assert!(client.exchange("", &Pkce::generate()).is_err());
    }

    #[test]
    fn key_info_reports_usage_and_limits() {
        let transport = FakeTransport::new(vec![HttpResponse {
            status: 200,
            body: json!({ "data": {
                "label": "Harness", "usage": 1.25, "limit": 10.0,
                "limit_remaining": 8.75, "is_free_tier": false
            } }),
        }]);
        let client = OpenRouterAuth::new(transport);
        let info = client.key_info("sk-or-v1-abc").unwrap();
        assert_eq!(
            info,
            KeyInfo {
                label: Some("Harness".into()),
                usage: 1.25,
                limit: Some(10.0),
                limit_remaining: Some(8.75),
                is_free_tier: false,
            }
        );
        assert_eq!(client.transport.seen.borrow()[0].0, KEY_INFO_URL);
    }

    #[test]
    fn a_keyless_response_defaults_to_zero_usage_not_a_guess() {
        let info = parse_key_info(&json!({ "data": {} })).unwrap();
        assert_eq!(info.usage, 0.0);
        assert_eq!(info.limit, None);
        assert!(parse_key_info(&json!({})).is_err());
    }

    #[test]
    fn disconnect_points_at_the_dashboard_because_a_key_cannot_revoke_itself() {
        assert_eq!(DISCONNECT_URL, "https://openrouter.ai/settings/keys");
        assert!(CODE_LIFETIME <= Duration::from_secs(600));
    }
}
