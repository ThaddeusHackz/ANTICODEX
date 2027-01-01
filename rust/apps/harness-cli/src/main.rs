//! `acx` — the first runnable surface of the Rust rebuild.
//!
//! This binary exists because a plan is not a product. It exercises the crates
//! that the GPUI apps will sit on, in a form that works over SSH and in CI:
//!
//! ```text
//! acx providers                       the eight providers, with what each needs
//! acx spring                          sampled spring curve + frame-guard trace
//! acx connect openrouter [options]    PKCE connect, key into the best store available
//! acx key-info                        label, usage and limits for the stored key
//! acx disconnect                      delete our copy, point at the dashboard
//! ```
//!
//! Nothing here is a placeholder: `connect` starts a real loopback listener,
//! opens the real authorisation URL, exchanges the real code and seals the real
//! key. What it does *not* do yet is draw a window — that is the next milestone.

use std::path::PathBuf;
use std::process::{Command, ExitCode};
use std::time::Duration;

use acx_motion::{FrameDecision, FrameGuard, Spring, SpringValue};
#[cfg(feature = "http")]
use acx_oauth::OpenRouterAuth;
use acx_oauth::{authorize_url, AuthOptions, LoopbackListener, Pkce, DEFAULT_CALLBACK_TIMEOUT};
use acx_providers::{chat_endpoint, headers, spec_for, ProviderId, PROVIDERS};
use acx_secrets::{redact, EncryptedStore, MemoryStore, SecretStore, StoreMode};

/// Keychain service name for the Harness.
const SERVICE: &str = "dev.anticodex.harness";
/// Secret name under which the OpenRouter key is stored.
const OPENROUTER_SLOT: &str = "openrouter";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let command = args.first().map(String::as_str).unwrap_or("help");
    let rest = &args[args.len().min(1)..];
    match command {
        "providers" => {
            print_providers();
            ExitCode::SUCCESS
        }
        "spring" => {
            print_spring();
            ExitCode::SUCCESS
        }
        "connect" => match rest.first().map(String::as_str) {
            Some("openrouter") | None => connect_openrouter(&rest[rest.len().min(1)..]),
            Some(other) => {
                eprintln!(
                    "acx: only OpenRouter has a one-click connect so far (asked for {other})."
                );
                eprintln!("     Other providers take a key: acx providers shows what each needs.");
                ExitCode::from(2)
            }
        },
        "key-info" => key_info(),
        "disconnect" => disconnect(),
        "help" | "--help" | "-h" => {
            print_help();
            ExitCode::SUCCESS
        }
        other => {
            eprintln!("acx: unknown command {other}");
            print_help();
            ExitCode::from(2)
        }
    }
}

fn print_help() {
    println!("acx — ANTICODEX Harness (Rust)");
    println!();
    println!("  acx providers                     list the eight providers");
    println!("  acx spring                        sample the motion engine");
    println!("  acx connect openrouter [opts]     connect an OpenRouter account (PKCE)");
    println!("      --label <text>                key label shown in the OpenRouter dashboard");
    println!("      --limit <usd>                 spend cap for the issued key");
    println!("      --timeout <secs>              how long to wait for the browser");
    println!("      --no-browser                  print the URL instead of opening it");
    println!("      --passphrase <text>           seal the key file with this passphrase");
    println!("  acx key-info                      usage and limits for the stored key");
    println!("  acx disconnect                    forget the key locally");
    println!();
    println!("Key storage uses the OS keychain when it answers, an Argon2id-sealed file");
    println!("when it does not, and process memory as the last resort — and it says which.");
}

fn print_providers() {
    println!(
        "{:<12} {:<26} {:<9} {:<9} key",
        "id", "label", "protocol", "auth"
    );
    for spec in PROVIDERS.iter() {
        let protocol = match spec.protocol {
            acx_providers::Protocol::OpenAiCompatible => "openai",
            acx_providers::Protocol::AnthropicMessages => "messages",
            acx_providers::Protocol::Gemini => "gemini",
        };
        let auth = match spec.auth {
            acx_providers::AuthStyle::Bearer => "bearer",
            acx_providers::AuthStyle::AnthropicKey => "x-api-key",
            acx_providers::AuthStyle::GoogleKey => "x-goog-key",
            acx_providers::AuthStyle::None => "none",
        };
        println!(
            "{:<12} {:<26} {:<9} {:<9} {}",
            spec.id.as_str(),
            spec.label,
            protocol,
            auth,
            if spec.requires_key {
                "required"
            } else {
                "not needed"
            }
        );
        println!("{:12} {}", "", spec.key_hint);
    }
    println!();
    println!("Streaming URLs (model-specific for Gemini):");
    for id in [
        ProviderId::OpenRouter,
        ProviderId::Anthropic,
        ProviderId::Ollama,
    ] {
        let spec = spec_for(id);
        println!(
            "  {}  {}",
            spec.id.as_str(),
            chat_endpoint(spec, spec.base_url, "MODEL")
        );
    }
    let google = spec_for(ProviderId::Google);
    println!(
        "  google  {}",
        chat_endpoint(google, google.base_url, "gemini-3-pro")
    );
    println!();
    println!("Header shape for a keyed request (Anthropic shown):");
    for (name, value) in headers(spec_for(ProviderId::Anthropic), Some("sk-ant-REDACTED")) {
        println!("  {name}: {value}");
    }
}

fn print_spring() {
    // Headless proof that the motion engine runs: sample a spring at 60 fps and
    // report the frame guard's decisions from a synthetic 90 ms stall.
    let mut value = SpringValue::new(0.0);
    let mut guard = FrameGuard::at_least_60fps();
    println!("spring: snappy, 60 fps, target 1.0");
    for frame in 0..24 {
        Spring::SNAPPY.step(&mut value, 1.0, 1.0 / 60.0);
        let elapsed = if frame == 12 {
            Duration::from_millis(90)
        } else {
            Duration::from_millis(11)
        };
        let decision = guard.record(elapsed);
        let bar = "#".repeat((value.position.clamp(0.0, 1.2) * 40.0) as usize);
        println!(
            "  {:>2}  {:<42} {:.3}  {}",
            frame,
            bar,
            value.position,
            match decision {
                FrameDecision::Animate => "animate",
                FrameDecision::Hold => "hold (over budget)",
            }
        );
    }
    println!(
        "settled: {}  worst frame: {:?}  overruns: {}",
        Spring::SNAPPY.is_settled(&value, 1.0),
        guard.worst(),
        guard.overruns()
    );
}

fn config_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("ACX_CONFIG_DIR") {
        return PathBuf::from(dir);
    }
    if let Ok(dir) = std::env::var("XDG_CONFIG_HOME") {
        return PathBuf::from(dir).join("anticodex");
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        return PathBuf::from(appdata).join("ANTICODEX");
    }
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(home).join(".config").join("anticodex")
}

/// Pick the strongest store the machine can actually honour, and say which.
fn open_store(passphrase: Option<String>) -> Box<dyn SecretStore> {
    if let Some(passphrase) = passphrase {
        let path = config_dir().join("keys.bin");
        match EncryptedStore::open(&path, passphrase) {
            Ok(store) => {
                println!("secrets: {} ({})", store.mode().describe(), path.display());
                return Box::new(store);
            }
            Err(e) => {
                eprintln!("secrets: could not open {}: {e}", path.display());
                eprintln!("secrets: falling back to memory — the key will not survive this run.");
                return Box::new(MemoryStore::new());
            }
        }
    }
    #[cfg(feature = "keychain")]
    {
        let mut store = acx_secrets::KeychainStore::new(SERVICE);
        match store.probe() {
            Ok(()) => {
                println!("secrets: {}", store.mode().describe());
                return Box::new(store);
            }
            Err(e) => println!("secrets: the OS keychain did not answer ({e})."),
        }
    }
    let passphrase = std::env::var("ACX_PASSPHRASE")
        .ok()
        .filter(|p| !p.is_empty());
    if let Some(passphrase) = passphrase {
        let path = config_dir().join("keys.bin");
        if let Ok(store) = EncryptedStore::open(&path, passphrase) {
            println!("secrets: {} ({})", store.mode().describe(), path.display());
            return Box::new(store);
        }
    }
    let mode = StoreMode::Memory;
    println!("secrets: {}", mode.describe());
    println!(
        "         set ACX_PASSPHRASE to seal keys in {} instead.",
        config_dir().join("keys.bin").display()
    );
    Box::new(MemoryStore::new())
}

fn connect_openrouter(args: &[String]) -> ExitCode {
    let mut label = Some("ANTICODEX Harness".to_string());
    let mut limit: Option<f64> = None;
    let mut timeout = DEFAULT_CALLBACK_TIMEOUT;
    let mut open_browser = true;
    let mut passphrase: Option<String> = None;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--label" => {
                i += 1;
                label = args.get(i).cloned();
            }
            "--limit" => {
                i += 1;
                limit = args.get(i).and_then(|v| v.parse::<f64>().ok());
                if limit.is_none() {
                    eprintln!("acx: --limit needs a number such as 10 or 12.50");
                    return ExitCode::from(2);
                }
            }
            "--timeout" => {
                i += 1;
                timeout = args
                    .get(i)
                    .and_then(|v| v.parse::<u64>().ok())
                    .map(Duration::from_secs)
                    .unwrap_or(timeout);
            }
            "--no-browser" => open_browser = false,
            "--passphrase" => {
                i += 1;
                passphrase = args.get(i).cloned();
            }
            other => {
                eprintln!("acx: unknown option {other}");
                return ExitCode::from(2);
            }
        }
        i += 1;
    }

    #[allow(unused_mut)] // only the http feature needs a mutable store
    let mut store = open_store(passphrase);
    let listener = match LoopbackListener::bind() {
        Ok(listener) => listener,
        Err(e) => {
            eprintln!("acx: could not open a loopback listener: {e}");
            eprintln!("acx: paste-code fallback is not wired yet; nothing was stored.");
            return ExitCode::FAILURE;
        }
    };
    let pkce = Pkce::generate();
    let options = AuthOptions {
        key_label: label,
        limit,
    };
    let url = match authorize_url(&pkce, &listener.callback_url(), &options) {
        Ok(url) => url,
        Err(e) => {
            eprintln!("acx: {e}");
            return ExitCode::FAILURE;
        }
    };
    println!();
    println!("Open this URL to authorise ANTICODEX (it expires in 10 minutes):");
    println!("  {url}");
    if open_browser && !open_in_browser(&url) {
        println!("(could not open a browser here — open the URL above yourself)");
    }
    println!();
    println!(
        "waiting up to {}s for the callback on {} …",
        timeout.as_secs(),
        listener.callback_url()
    );
    let callback = match listener.accept_code(pkce.state(), timeout) {
        Ok(callback) => callback,
        Err(e) => {
            eprintln!("acx: {e}");
            return ExitCode::FAILURE;
        }
    };
    println!("code received; exchanging it for a key …");

    #[cfg(feature = "http")]
    {
        let client = OpenRouterAuth::new(acx_oauth::UreqTransport);
        match client.exchange(&callback.code, &pkce) {
            Ok(issued) => {
                if let Err(e) = store.put(OPENROUTER_SLOT, issued.key.as_str()) {
                    eprintln!("acx: could not store the key: {e}");
                    return ExitCode::FAILURE;
                }
                println!(
                    "connected. key {} ({})",
                    redact(issued.key.as_str()),
                    store.mode().describe()
                );
                match client.key_info(issued.key.as_str()) {
                    Ok(info) => print_key_info(&info),
                    Err(e) => println!("(usage not readable yet: {e})"),
                }
                ExitCode::SUCCESS
            }
            Err(e) => {
                eprintln!("acx: {e}");
                ExitCode::FAILURE
            }
        }
    }
    #[cfg(not(feature = "http"))]
    {
        eprintln!("acx: built without the `http` feature, so the code could not be exchanged.");
        eprintln!("acx: rebuild with --features http (the shipped app enables it).");
        let _ = callback;
        ExitCode::FAILURE
    }
}

fn open_in_browser(url: &str) -> bool {
    let (program, args): (&str, Vec<&str>) = if cfg!(target_os = "macos") {
        ("open", vec![url])
    } else if cfg!(target_os = "windows") {
        ("cmd", vec!["/C", "start", ""])
    } else {
        ("xdg-open", vec![url])
    };
    let mut command = Command::new(program);
    command.args(&args);
    if cfg!(target_os = "windows") {
        command.arg(url);
    }
    command.spawn().map(|_| true).unwrap_or(false)
}

fn print_key_info(info: &acx_oauth::KeyInfo) {
    println!("label:      {}", info.label.as_deref().unwrap_or("(none)"));
    println!("usage:      ${:.2}", info.usage);
    match info.limit {
        Some(limit) => println!("limit:      ${limit:.2}"),
        None => println!("limit:      none set"),
    }
    match info.limit_remaining {
        Some(remaining) => println!("remaining:  ${remaining:.2}"),
        None => println!("remaining:  unlimited"),
    }
    println!(
        "free tier:  {}",
        if info.is_free_tier { "yes" } else { "no" }
    );
}

fn key_info() -> ExitCode {
    let store = open_store(None);
    let key = match store.get(OPENROUTER_SLOT) {
        Ok(Some(key)) => key,
        Ok(None) => {
            eprintln!("acx: no OpenRouter key stored. Run: acx connect openrouter");
            return ExitCode::FAILURE;
        }
        Err(e) => {
            eprintln!("acx: {e}");
            return ExitCode::FAILURE;
        }
    };
    #[cfg(feature = "http")]
    {
        let client = OpenRouterAuth::new(acx_oauth::UreqTransport);
        match client.key_info(key.as_str()) {
            Ok(info) => {
                println!("key: {}", redact(key.as_str()));
                print_key_info(&info);
                ExitCode::SUCCESS
            }
            Err(e) => {
                eprintln!("acx: {e}");
                ExitCode::FAILURE
            }
        }
    }
    #[cfg(not(feature = "http"))]
    {
        eprintln!("acx: built without the `http` feature.");
        let _ = key;
        ExitCode::FAILURE
    }
}

fn disconnect() -> ExitCode {
    let mut store = open_store(None);
    match store.delete(OPENROUTER_SLOT) {
        Ok(true) => {
            println!("removed the local copy of the OpenRouter key.");
            println!(
                "a user key cannot revoke itself — revoke it here: {}",
                acx_oauth::DISCONNECT_URL
            );
            ExitCode::SUCCESS
        }
        Ok(false) => {
            println!("nothing stored; nothing to remove.");
            println!(
                "if the key exists elsewhere, revoke it here: {}",
                acx_oauth::DISCONNECT_URL
            );
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("acx: {e}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_config_dir_honours_the_override_first() {
        std::env::set_var("ACX_CONFIG_DIR", "/tmp/acx-test");
        assert_eq!(config_dir(), PathBuf::from("/tmp/acx-test"));
        std::env::remove_var("ACX_CONFIG_DIR");
    }

    #[test]
    fn a_memory_store_never_claims_persistence() {
        let store = MemoryStore::new();
        assert!(!store.mode().is_persistent());
        assert!(store.mode().describe().contains("disappears"));
    }

    #[test]
    fn redaction_is_what_the_ui_prints() {
        let key = "sk-or-v1-0123456789abcdef";
        let shown = redact(key);
        assert_eq!(shown, "sk-or-…cdef");
        assert!(
            !shown.contains("0123456789ab"),
            "the middle must never print"
        );
    }
}
