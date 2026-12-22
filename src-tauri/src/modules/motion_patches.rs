//! Signed, data-only gait snapshots from the personal fork. No scripts, executable updates,
//! paths or arbitrary URLs in a patch. The full Tauri updater is unchanged.
use base64::{Engine as _, engine::general_purpose::STANDARD};
use futures_util::StreamExt;
use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};
use std::{io::Write, path::PathBuf, time::Duration};
use tauri::{Emitter, Manager};

const MAX_BYTES: usize = 16 * 1024;
const ROOT: &str = "https://github.com/ekLuke/OtakuSoul/releases/download";
static INSTALL: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tuning {
    cycle_hz: f64,
    stride_front: f64,
    clearance: f64,
    heel_pitch: f64,
    toe_pitch: f64,
    hip_roll: f64,
    torso_roll: f64,
    arm_swing: f64,
    elbow_swing: f64,
}
impl Tuning {
    fn valid(&self) -> bool {
        [
            (self.cycle_hz, 0.55, 1.4), (self.stride_front, 0.065, 0.15),
            (self.clearance, 0.006, 0.04), (self.heel_pitch, -0.5, -0.1),
            (self.toe_pitch, 0.1, 0.65), (self.hip_roll, 0.0, 0.09),
            (self.torso_roll, 0.0, 0.09), (self.arm_swing, 0.3, 1.8),
            (self.elbow_swing, 0.0, 0.22),
        ].iter().all(|(value, min, max)| value.is_finite() && value >= min && value <= max)
    }
}
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Patch {
    schema: u32,
    channel: String,
    revision: u32,
    tuning: Tuning,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Envelope { payload: String, signature: String }
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Installed { envelope: Envelope, enabled: bool }
#[derive(Serialize)]
pub struct PatchCheck {
    channel: &'static str,
    current: u32,
    available: Option<u32>,
    bytes: Option<usize>,
    enabled: bool,
    check_failed: bool,
}
#[derive(Serialize)]
pub struct PatchInfo { channel: &'static str, revision: u32, enabled: bool }

fn channel() -> &'static str {
    if env!("CARGO_PKG_VERSION").contains("-beta.") { "beta" } else { "stable" }
}
fn cache() -> PathBuf {
    crate::modules::paths::base_dirs().1.join("fork-patches").join(format!("motion-v1-{}.json", channel()))
}
fn key(app: &tauri::AppHandle) -> Result<String, String> {
    app.config().plugins.0.get("updater").and_then(|v| v["pubkey"].as_str())
        .filter(|value| !value.trim().is_empty()).map(str::to_owned)
        .ok_or_else(|| "No trusted fork signing key".to_string())
}
fn decode_b64(s: &str) -> Result<String, String> {
    let bytes = STANDARD.decode(s.trim()).map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|e| e.to_string())
}
fn parse(payload: &str, expected_channel: &str) -> Result<Patch, String> {
    if payload.len() > MAX_BYTES { return Err("Motion patch exceeds size limit".into()); }
    let patch: Patch = serde_json::from_str(payload).map_err(|e| e.to_string())?;
    if patch.schema != 1 || patch.channel != expected_channel || patch.revision == 0 || !patch.tuning.valid() {
        return Err("Invalid or incompatible motion patch".into());
    }
    Ok(patch)
}
fn verify(envelope: &Envelope, trusted_key: &str, expected_channel: &str) -> Result<Patch, String> {
    if envelope.signature.len() > MAX_BYTES { return Err("Motion signature exceeds size limit".into()); }
    let public = PublicKey::decode(&decode_b64(trusted_key)?).map_err(|e| e.to_string())?;
    let signature = Signature::decode(&decode_b64(&envelope.signature)?).map_err(|e| e.to_string())?;
    public.verify(envelope.payload.as_bytes(), &signature, false).map_err(|e| e.to_string())?;
    parse(&envelope.payload, expected_channel)
}
fn installed(trusted_key: &str) -> Option<(Installed, Patch)> {
    let path = cache();
    if std::fs::metadata(&path).ok()?.len() > (MAX_BYTES * 8) as u64 { return None; }
    let stored: Installed = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    let patch = verify(&stored.envelope, trusted_key, channel()).ok()?;
    Some((stored, patch))
}
async fn bounded(client: &reqwest::Client, name: &str) -> Result<Option<String>, String> {
    // Fixed names and the running core's channel; no caller-supplied path or URL.
    let url = format!("{ROOT}/otaku-motion-v1-{}/{name}", channel());
    let response = client.get(url).send().await.map_err(|e| e.to_string())?;
    if response.status() == reqwest::StatusCode::NOT_FOUND { return Ok(None); }
    let response = response.error_for_status().map_err(|e| e.to_string())?;
    let mut stream = response.bytes_stream();
    let mut bytes = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        if bytes.len().saturating_add(chunk.len()) > MAX_BYTES { return Err("Motion patch exceeds size limit".into()); }
        bytes.extend_from_slice(&chunk);
    }
    String::from_utf8(bytes).map(Some).map_err(|e| e.to_string())
}
async fn available(trusted_key: &str) -> Result<Option<(Envelope, Patch)>, String> {
    let client = reqwest::Client::builder().timeout(Duration::from_secs(12))
        .user_agent("OtakuSoul-motion-patches").build().map_err(|e| e.to_string())?;
    let Some(payload) = bounded(&client, "motion.json").await? else { return Ok(None); };
    let signature = bounded(&client, "motion.json.sig").await?.ok_or("Missing motion patch signature")?;
    let envelope = Envelope { payload, signature };
    let patch = verify(&envelope, trusted_key, channel())?;
    Ok(Some((envelope, patch)))
}
#[tauri::command]
pub async fn check_motion_patch(app: tauri::AppHandle) -> Result<PatchCheck, String> {
    let trusted = key(&app)?;
    let saved = installed(&trusted);
    let current = saved.as_ref().map_or(0, |(_, p)| p.revision);
    let enabled = saved.as_ref().is_some_and(|(s, _)| s.enabled);
    let (candidate, check_failed) = match available(&trusted).await {
        Ok(candidate) => (candidate.filter(|(_, p)| p.revision > current), false),
        Err(error) => { tracing::warn!("Motion patch check failed: {error}"); (None, true) }
    };
    Ok(PatchCheck { channel: channel(), current, available: candidate.as_ref().map(|(_, p)| p.revision),
        bytes: candidate.map(|(e, _)| e.payload.len() + e.signature.len()), enabled, check_failed })
}
#[tauri::command]
pub async fn install_motion_patch(app: tauri::AppHandle, revision: u32) -> Result<PatchInfo, String> {
    let trusted = key(&app)?;
    let (envelope, patch) = available(&trusted).await?.ok_or("Motion patch is no longer available")?;
    let _guard = INSTALL.lock().await;
    if patch.revision != revision || revision <= installed(&trusted).map_or(0, |(_, p)| p.revision) {
        return Err("Motion patch changed; check again".into());
    }
    save(&Installed { envelope, enabled: true })?;
    notify(&app);
    Ok(PatchInfo { channel: channel(), revision, enabled: true })
}
fn save(stored: &Installed) -> Result<(), String> {
    let target = cache();
    let parent = target.parent().ok_or("Missing patch directory")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    let encoded = serde_json::to_vec(stored).map_err(|e| e.to_string())?;
    temp.write_all(&encoded).and_then(|_| temp.as_file().sync_all()).map_err(|e| e.to_string())?;
    temp.persist(&target).map_err(|e| e.to_string())?;
    Ok(())
}
fn notify(app: &tauri::AppHandle) {
    if let Err(e) = app.emit("motion-patch-changed", ()) { tracing::warn!("Motion patch notification failed: {e}"); }
}
#[tauri::command]
pub async fn set_motion_patch_enabled(app: tauri::AppHandle, enabled: bool) -> Result<PatchInfo, String> {
    let trusted = key(&app)?;
    let _guard = INSTALL.lock().await;
    let (mut stored, patch) = installed(&trusted).ok_or("No verified motion patch is installed")?;
    stored.enabled = enabled;
    save(&stored)?;
    notify(&app);
    Ok(PatchInfo { channel: channel(), revision: patch.revision, enabled })
}
#[tauri::command]
pub fn load_motion_tuning(app: tauri::AppHandle) -> Option<Tuning> {
    installed(&key(&app).ok()?).filter(|(stored, _)| stored.enabled).map(|(_, patch)| patch.tuning)
}

#[cfg(test)]
mod tests {
    use super::*;
    const VALID: &str = include_str!("../../tests/fixtures/motion-patch/motion.json");
    #[test]
    fn validates_exact_schema_channel_and_bounds() {
        assert!(parse(VALID, "beta").is_ok());
        assert!(parse(VALID, "stable").is_err());
        assert!(parse(&VALID.replace("0.85", "99"), "beta").is_err());
        assert!(parse(&VALID.replace("\"schema\": 1", "\"schema\": 2"), "beta").is_err());
        assert!(parse(&VALID.replace("\"schema\": 1", "\"schema\": 1, \"path\": \"evil\""), "beta").is_err());
    }
    #[test]
    fn tauri_signed_fixture_is_verified_and_tampering_is_rejected() {
        let public = include_str!("../../tests/fixtures/motion-patch/test.pub");
        let sig = include_str!("../../tests/fixtures/motion-patch/motion.json.sig");
        let envelope = Envelope { payload: VALID.into(), signature: sig.into() };
        assert_eq!(verify(&envelope, public, "beta").unwrap().revision, 1);
        assert!(verify(&envelope, public, "stable").is_err());
        let changed = Envelope { payload: VALID.replace("0.85", "0.86"), signature: sig.into() };
        assert!(verify(&changed, public, "beta").is_err());
    }
    #[test]
    fn invalid_signature_is_not_accepted() {
        let envelope = Envelope { payload: VALID.into(), signature: "invalid".into() };
        assert!(verify(&envelope, "invalid", "beta").is_err());
    }
}
