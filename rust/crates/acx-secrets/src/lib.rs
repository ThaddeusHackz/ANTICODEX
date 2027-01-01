//! Secret storage, and an honest answer to "how well is this hidden?".
//!
//! The product rule is that no app may claim a protection it does not have. A
//! Linux box without a Secret Service cannot encrypt to the OS keychain, so the
//! fallback ([`EncryptedStore`], XChaCha20-Poly1305 with an Argon2id-derived key)
//! reports [`StoreMode::EncryptedFile`] and the UI must say so. When nothing
//! persistent is available the store reports [`StoreMode::Memory`] and the
//! secret is gone when the process exits.
//!
//! Keys are held in [`Zeroizing`] buffers so a dropped store scrubs its memory.

#![forbid(unsafe_code)]

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use argon2::Argon2;
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

/// First eight bytes of every encrypted store file.
pub const FILE_MAGIC: &[u8; 8] = b"ACXSEC01";

const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 24;
const KEY_LEN: usize = 32;
const HEADER_LEN: usize = 8 + SALT_LEN + NONCE_LEN;

/// Everything that can go wrong with a secret store.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum SecretError {
    /// The store file could not be read or written.
    #[error("secret store i/o failed: {0}")]
    Io(String),
    /// The passphrase does not open this file.
    #[error("this store was sealed with a different passphrase")]
    WrongPassphrase,
    /// The file is not one of ours, or has been edited.
    #[error("this secret file is corrupt or was tampered with")]
    Corrupt,
    /// An encrypted store was opened without a passphrase.
    #[error("the encrypted store needs a passphrase")]
    NoPassphrase,
    /// The OS keychain refused.
    #[error("the OS keychain is unavailable: {0}")]
    KeychainUnavailable(String),
}

/// Result alias for the crate.
pub type Result<T> = std::result::Result<T, SecretError>;

/// How a store is actually protecting what it holds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StoreMode {
    /// OS keychain: Keychain on macOS, Credential Manager on Windows, Secret
    /// Service on Linux.
    Keychain,
    /// A file we encrypted ourselves, unlocked by a passphrase.
    EncryptedFile,
    /// Process memory only; lost on exit.
    Memory,
}

impl StoreMode {
    /// A sentence the UI can print verbatim. Never overstates.
    #[must_use]
    pub const fn describe(&self) -> &'static str {
        match self {
            StoreMode::Keychain => "Stored in the OS keychain.",
            StoreMode::EncryptedFile => {
                "Encrypted on disk with your passphrase, not in the OS keychain."
            }
            StoreMode::Memory => "Held in memory only; this key disappears when the app quits.",
        }
    }

    /// Whether the secret survives a restart.
    #[must_use]
    pub const fn is_persistent(&self) -> bool {
        !matches!(self, StoreMode::Memory)
    }

    /// Whether the platform protected the secret without our help.
    #[must_use]
    pub const fn is_os_protected(&self) -> bool {
        matches!(self, StoreMode::Keychain)
    }
}

/// A key/value secret store.
pub trait SecretStore {
    /// How this store protects its contents, right now.
    fn mode(&self) -> StoreMode;
    /// Create or replace a secret.
    fn put(&mut self, name: &str, value: &str) -> Result<()>;
    /// Read a secret, or `None` when it was never stored.
    fn get(&self, name: &str) -> Result<Option<Zeroizing<String>>>;
    /// Remove a secret. Returns whether it existed.
    fn delete(&mut self, name: &str) -> Result<bool>;
    /// Every stored name, sorted. Values are never listed.
    fn names(&self) -> Result<Vec<String>>;
}

/// Process-memory store. Used by tests and by the "no persistence available"
/// path, which the app must report rather than hide.
#[derive(Default)]
pub struct MemoryStore {
    entries: BTreeMap<String, Zeroizing<String>>,
}

impl MemoryStore {
    /// An empty store.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }
}

impl SecretStore for MemoryStore {
    fn mode(&self) -> StoreMode {
        StoreMode::Memory
    }

    fn put(&mut self, name: &str, value: &str) -> Result<()> {
        validate_name(name)?;
        self.entries
            .insert(name.to_string(), Zeroizing::new(value.to_string()));
        Ok(())
    }

    fn get(&self, name: &str) -> Result<Option<Zeroizing<String>>> {
        Ok(self.entries.get(name).cloned())
    }

    fn delete(&mut self, name: &str) -> Result<bool> {
        Ok(self.entries.remove(name).is_some())
    }

    fn names(&self) -> Result<Vec<String>> {
        Ok(self.entries.keys().cloned().collect())
    }
}

#[derive(Serialize, Deserialize)]
struct StoreFile {
    version: u8,
    entries: BTreeMap<String, String>,
}

/// A passphrase-sealed file store.
///
/// File layout: `ACXSEC01` | 16-byte salt | 24-byte nonce | ciphertext.
/// The key is Argon2id(passphrase, salt, m=19456 KiB, t=2, p=1, 32 bytes). The
/// header is authenticated as associated data, so a swapped salt is a failure,
/// not a silent decrypt with the wrong key.
#[derive(Debug)]
pub struct EncryptedStore {
    path: PathBuf,
    passphrase: Zeroizing<String>,
    entries: BTreeMap<String, Zeroizing<String>>,
}

impl EncryptedStore {
    /// Open (or create) the store at `path`. The passphrase is kept for the
    /// lifetime of the store so every write is sealed the same way.
    pub fn open(path: impl Into<PathBuf>, passphrase: impl Into<String>) -> Result<Self> {
        let passphrase = Zeroizing::new(passphrase.into());
        if passphrase.is_empty() {
            return Err(SecretError::NoPassphrase);
        }
        let mut store = Self {
            path: path.into(),
            passphrase,
            entries: BTreeMap::new(),
        };
        store.load()?;
        Ok(store)
    }

    /// Where this store lives.
    #[must_use]
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Re-read the file. A missing file is an empty store, not an error.
    pub fn load(&mut self) -> Result<()> {
        match fs::read(&self.path) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                self.entries.clear();
                Ok(())
            }
            Err(e) => Err(SecretError::Io(e.to_string())),
            Ok(bytes) => {
                let plaintext = open_sealed(&self.passphrase, &bytes)?;
                let file: StoreFile = serde_json::from_slice(&plaintext)
                    .map_err(|e| SecretError::Io(format!("unreadable store payload: {e}")))?;
                self.entries = file
                    .entries
                    .into_iter()
                    .map(|(k, v)| (k, Zeroizing::new(v)))
                    .collect();
                Ok(())
            }
        }
    }

    fn save(&self) -> Result<()> {
        let file = StoreFile {
            version: 1,
            entries: self
                .entries
                .iter()
                .map(|(k, v)| (k.clone(), v.as_str().to_string()))
                .collect(),
        };
        let plaintext = serde_json::to_vec(&file)
            .map_err(|e| SecretError::Io(format!("could not serialise store: {e}")))?;
        let sealed = seal(&self.passphrase, &plaintext)?;
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| SecretError::Io(e.to_string()))?;
        }
        let staging = self.path.with_extension("tmp");
        fs::write(&staging, &sealed).map_err(|e| SecretError::Io(e.to_string()))?;
        restrict_permissions(&staging)?;
        fs::rename(&staging, &self.path).map_err(|e| SecretError::Io(e.to_string()))?;
        Ok(())
    }
}

impl SecretStore for EncryptedStore {
    fn mode(&self) -> StoreMode {
        StoreMode::EncryptedFile
    }

    fn put(&mut self, name: &str, value: &str) -> Result<()> {
        validate_name(name)?;
        self.entries
            .insert(name.to_string(), Zeroizing::new(value.to_string()));
        self.save()
    }

    fn get(&self, name: &str) -> Result<Option<Zeroizing<String>>> {
        Ok(self.entries.get(name).cloned())
    }

    fn delete(&mut self, name: &str) -> Result<bool> {
        let existed = self.entries.remove(name).is_some();
        if existed {
            self.save()?;
        }
        Ok(existed)
    }

    fn names(&self) -> Result<Vec<String>> {
        Ok(self.entries.keys().cloned().collect())
    }
}

fn validate_name(name: &str) -> Result<()> {
    if name.is_empty() || name.len() > 128 {
        return Err(SecretError::Io("secret name must be 1..=128 bytes".into()));
    }
    if name.chars().any(|c| c.is_control()) {
        return Err(SecretError::Io(
            "secret name must not contain control characters".into(),
        ));
    }
    Ok(())
}

fn seal(passphrase: &str, plaintext: &[u8]) -> Result<Vec<u8>> {
    let mut salt = [0u8; SALT_LEN];
    let mut nonce = [0u8; NONCE_LEN];
    rand::rngs::OsRng.fill_bytes(&mut salt);
    rand::rngs::OsRng.fill_bytes(&mut nonce);
    let key = derive_key(passphrase, &salt)?;
    let cipher = XChaCha20Poly1305::new_from_slice(&key[..])
        .map_err(|e| SecretError::Io(format!("cipher init failed: {e}")))?;
    let mut out = Vec::with_capacity(HEADER_LEN + plaintext.len() + 16);
    out.extend_from_slice(FILE_MAGIC);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce);
    let aad = &out[..HEADER_LEN];
    let ciphertext = cipher
        .encrypt(
            XNonce::from_slice(&nonce),
            Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| SecretError::Corrupt)?;
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

fn open_sealed(passphrase: &str, bytes: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
    if bytes.len() <= HEADER_LEN || &bytes[..8] != FILE_MAGIC {
        return Err(SecretError::Corrupt);
    }
    let salt = &bytes[8..8 + SALT_LEN];
    let nonce = &bytes[8 + SALT_LEN..HEADER_LEN];
    let key = derive_key(passphrase, salt)?;
    let cipher = XChaCha20Poly1305::new_from_slice(&key[..])
        .map_err(|e| SecretError::Io(format!("cipher init failed: {e}")))?;
    let plaintext = cipher
        .decrypt(
            XNonce::from_slice(nonce),
            Payload {
                msg: &bytes[HEADER_LEN..],
                aad: &bytes[..HEADER_LEN],
            },
        )
        .map_err(|_| SecretError::WrongPassphrase)?;
    Ok(Zeroizing::new(plaintext))
}

fn derive_key(passphrase: &str, salt: &[u8]) -> Result<Zeroizing<[u8; KEY_LEN]>> {
    let mut key = Zeroizing::new([0u8; KEY_LEN]);
    // Argon2::default() is Argon2id v19 with m=19456 KiB, t=2, p=1.
    Argon2::default()
        .hash_password_into(passphrase.as_bytes(), salt, &mut key[..])
        .map_err(|e| SecretError::Io(format!("key derivation failed: {e}")))?;
    Ok(key)
}

#[cfg(unix)]
fn restrict_permissions(path: &Path) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let permissions = fs::Permissions::from_mode(0o600);
    fs::set_permissions(path, permissions).map_err(|e| SecretError::Io(e.to_string()))
}

#[cfg(not(unix))]
fn restrict_permissions(_path: &Path) -> Result<()> {
    Ok(())
}

/// A safe rendering of a secret for logs and screenshots: `sk-or-v1-…f3a2`.
///
/// Anything short enough that a prefix and suffix would reconstruct most of it
/// collapses to a bare ellipsis.
#[must_use]
pub fn redact(secret: &str) -> String {
    let chars: Vec<char> = secret.chars().collect();
    if chars.len() <= 12 {
        return "…".to_string();
    }
    let head: String = chars[..6].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{head}…{tail}")
}

#[cfg(feature = "keychain")]
mod keychain {
    use super::{validate_name, Result, SecretError, SecretStore, StoreMode};
    use zeroize::Zeroizing;

    /// OS keychain-backed store: Keychain, Credential Manager, Secret Service.
    pub struct KeychainStore {
        service: String,
    }

    impl KeychainStore {
        /// Bind to a keychain service name, e.g. `"dev.anticodex.harness"`.
        #[must_use]
        pub fn new(service: impl Into<String>) -> Self {
            Self {
                service: service.into(),
            }
        }

        fn entry(&self, name: &str) -> Result<keyring::Entry> {
            keyring::Entry::new(&self.service, name)
                .map_err(|e| SecretError::KeychainUnavailable(e.to_string()))
        }

        /// Write, read back and delete a probe entry. Called at startup so the
        /// UI can say "the keychain works" instead of assuming it.
        pub fn probe(&mut self) -> Result<()> {
            let probe = format!("probe-{}", std::process::id());
            self.put(&probe, "ok")?;
            let value = self.get(&probe)?;
            let _ = self.delete(&probe);
            match value {
                Some(v) if v.as_str() == "ok" => Ok(()),
                _ => Err(SecretError::KeychainUnavailable(
                    "probe did not read back".into(),
                )),
            }
        }
    }

    impl SecretStore for KeychainStore {
        fn mode(&self) -> StoreMode {
            StoreMode::Keychain
        }

        fn put(&mut self, name: &str, value: &str) -> Result<()> {
            validate_name(name)?;
            self.entry(name)?
                .set_password(value)
                .map_err(|e| SecretError::KeychainUnavailable(e.to_string()))
        }

        fn get(&self, name: &str) -> Result<Option<Zeroizing<String>>> {
            match self.entry(name)?.get_password() {
                Ok(value) => Ok(Some(Zeroizing::new(value))),
                Err(keyring::Error::NoEntry) => Ok(None),
                Err(e) => Err(SecretError::KeychainUnavailable(e.to_string())),
            }
        }

        fn delete(&mut self, name: &str) -> Result<bool> {
            match self.entry(name)?.delete_credential() {
                Ok(()) => Ok(true),
                Err(keyring::Error::NoEntry) => Ok(false),
                Err(e) => Err(SecretError::KeychainUnavailable(e.to_string())),
            }
        }

        fn names(&self) -> Result<Vec<String>> {
            // The keyring crate has no cross-platform enumeration, and inventing
            // one would mean listing something the OS cannot list. The app keeps
            // its own index of names.
            Ok(Vec::new())
        }
    }
}

#[cfg(feature = "keychain")]
pub use keychain::KeychainStore;

/// Removes a test store directory without leaking a panic into the test.
#[doc(hidden)]
pub fn cleanup_test_dir(path: &Path) {
    let _ = fs::remove_dir_all(path);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn scratch(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("acx-secrets-{name}-{}-{nanos}", std::process::id()))
    }

    #[test]
    fn memory_store_round_trips_and_forgets_on_drop() {
        let mut store = MemoryStore::new();
        assert_eq!(store.mode(), StoreMode::Memory);
        assert!(!store.mode().is_persistent());
        store.put("openrouter", "sk-or-v1-abcdef123456").unwrap();
        assert_eq!(
            store.get("openrouter").unwrap().unwrap().as_str(),
            "sk-or-v1-abcdef123456"
        );
        assert_eq!(store.names().unwrap(), vec!["openrouter".to_string()]);
        assert!(store.delete("openrouter").unwrap());
        assert!(!store.delete("openrouter").unwrap());
        assert!(store.get("openrouter").unwrap().is_none());
    }

    #[test]
    fn an_encrypted_store_round_trips_across_reopen() {
        let dir = scratch("roundtrip");
        let path = dir.join("keys.bin");
        {
            let mut store = EncryptedStore::open(&path, "correct horse battery").unwrap();
            assert_eq!(store.mode(), StoreMode::EncryptedFile);
            store.put("openrouter", "sk-or-v1-1234567890").unwrap();
            store.put("ollama", "http://127.0.0.1:11434").unwrap();
        }
        let reopened = EncryptedStore::open(&path, "correct horse battery").unwrap();
        assert_eq!(
            reopened.get("openrouter").unwrap().unwrap().as_str(),
            "sk-or-v1-1234567890"
        );
        assert_eq!(reopened.names().unwrap().len(), 2);
        cleanup_test_dir(&dir);
    }

    #[test]
    fn the_plaintext_never_reaches_the_disk() {
        let dir = scratch("plaintext");
        let path = dir.join("keys.bin");
        let mut store = EncryptedStore::open(&path, "passphrase-one").unwrap();
        store.put("openrouter", "sk-or-v1-DO-NOT-LEAK-ME").unwrap();
        let raw = fs::read(&path).unwrap();
        let haystack = String::from_utf8_lossy(&raw);
        assert!(
            !haystack.contains("DO-NOT-LEAK-ME"),
            "secret found in the sealed file"
        );
        assert!(
            !haystack.contains("openrouter"),
            "key name found in the sealed file"
        );
        assert_eq!(&raw[..8], FILE_MAGIC);
        cleanup_test_dir(&dir);
    }

    #[test]
    fn the_wrong_passphrase_is_a_named_error_not_a_panic() {
        let dir = scratch("wrongpass");
        let path = dir.join("keys.bin");
        {
            let mut store = EncryptedStore::open(&path, "right").unwrap();
            store.put("openrouter", "sk-or-v1-abcdefghijkl").unwrap();
        }
        let err = EncryptedStore::open(&path, "wrong").expect_err("must not open");
        assert_eq!(err, SecretError::WrongPassphrase);
        cleanup_test_dir(&dir);
    }

    #[test]
    fn tampering_with_the_header_is_detected() {
        let dir = scratch("tamper");
        let path = dir.join("keys.bin");
        {
            let mut store = EncryptedStore::open(&path, "passphrase").unwrap();
            store.put("openrouter", "sk-or-v1-abcdefghijkl").unwrap();
        }
        let mut raw = fs::read(&path).unwrap();
        raw[10] ^= 0xff; // flip a salt byte: the auth tag must fail
        fs::write(&path, &raw).unwrap();
        assert!(EncryptedStore::open(&path, "passphrase").is_err());
        raw[..8].copy_from_slice(b"NOTOURS1");
        fs::write(&path, &raw).unwrap();
        assert_eq!(
            EncryptedStore::open(&path, "passphrase").unwrap_err(),
            SecretError::Corrupt
        );
        cleanup_test_dir(&dir);
    }

    #[test]
    fn an_empty_passphrase_is_refused_rather_than_silently_unprotected() {
        let dir = scratch("empty");
        let err = EncryptedStore::open(dir.join("keys.bin"), "").expect_err("must refuse");
        assert_eq!(err, SecretError::NoPassphrase);
        assert_eq!(err.to_string(), "the encrypted store needs a passphrase");
    }

    #[test]
    fn deleting_rewrites_the_file_sealed() {
        let dir = scratch("delete");
        let path = dir.join("keys.bin");
        let mut store = EncryptedStore::open(&path, "passphrase").unwrap();
        store.put("a", "one").unwrap();
        store.put("b", "two").unwrap();
        assert!(store.delete("a").unwrap());
        let reopened = EncryptedStore::open(&path, "passphrase").unwrap();
        assert_eq!(reopened.names().unwrap(), vec!["b".to_string()]);
        cleanup_test_dir(&dir);
    }

    #[test]
    fn redaction_keeps_a_hint_and_hides_the_secret() {
        // Six prefix characters and four suffix characters survive; the middle
        // is what identifies the key and it never prints.
        let shown = redact("sk-or-v1-0123456789abcdef");
        assert_eq!(shown, "sk-or-…cdef");
        assert!(!shown.contains("0123456789"), "the middle must never print");
        assert_eq!(redact("short"), "…");
        assert_eq!(redact(""), "…");
    }

    #[test]
    fn store_modes_describe_themselves_without_overstating() {
        assert!(StoreMode::Keychain.is_os_protected());
        assert!(!StoreMode::EncryptedFile.is_os_protected());
        assert!(StoreMode::EncryptedFile
            .describe()
            .contains("not in the OS keychain"));
        assert!(StoreMode::Memory.describe().contains("disappears"));
        assert!(!StoreMode::Memory.is_persistent());
    }

    #[test]
    fn names_are_validated() {
        let mut store = MemoryStore::new();
        assert!(store.put("", "x").is_err());
        assert!(store.put("bad\nname", "x").is_err());
        assert!(store.put(&"n".repeat(129), "x").is_err());
        assert!(store.put(&"n".repeat(128), "x").is_ok());
    }
}
