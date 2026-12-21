use crate::modules::updater::UpdateInfo;
#[cfg(any(desktop, test))]
use reqwest::Url;
use semver::Version;
use serde::{Deserialize, Serialize};
use std::time::Duration;

const FORK_RELEASES: &str = "https://github.com/ekLuke/OtakuSoul/releases";
const FORK_RELEASE_API: &str = "https://api.github.com/repos/ekLuke/OtakuSoul/releases?per_page=50";

#[cfg(desktop)]
#[derive(Deserialize)]
struct GitHubAsset {
    name: String,
}

#[derive(Deserialize)]
struct GitHubRelease {
    tag_name: String,
    prerelease: bool,
    draft: bool,
    body: Option<String>,
    published_at: Option<String>,
    #[cfg(desktop)]
    assets: Vec<GitHubAsset>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedForkUpdate {
    rid: tauri::ResourceId,
    version: String,
    current_version: String,
    raw_json: serde_json::Value,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BetaCheck {
    info: UpdateInfo,
    signed_update: Option<PreparedForkUpdate>,
}

/// Allow only regular Stable and explicitly versioned Beta tags. Strict SemVer validation
/// also prevents slashes, encodings, metadata and path traversal in constructed asset URLs.
fn release_version(release: &GitHubRelease) -> Option<Version> {
    if release.draft {
        return None;
    }
    let raw = release.tag_name.as_str();
    let version = if release.prerelease {
        raw.strip_prefix("otaku-win-beta-v")
            .or_else(|| raw.strip_prefix('v'))?
    } else {
        raw.strip_prefix("otaku-win-v")
            .or_else(|| raw.strip_prefix('v'))?
    };
    let parsed = Version::parse(version).ok()?;
    if !parsed.build.is_empty() || parsed.to_string() != version {
        return None;
    }
    let valid_channel = if release.prerelease {
        parsed
            .pre
            .as_str()
            .strip_prefix("beta.")
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()))
    } else {
        parsed.pre.is_empty()
    };
    valid_channel.then_some(parsed)
}

fn latest_for_beta(releases: Vec<GitHubRelease>) -> Option<(Version, GitHubRelease)> {
    // Beta subscribers also get a newer Stable release, never an older Beta.
    releases
        .into_iter()
        .filter_map(|release| Some((release_version(&release)?, release)))
        .max_by(|(a, _), (b, _)| a.cmp_precedence(b))
}

#[cfg(any(desktop, test))]
fn fork_release_asset(url: &Url, tag: &str) -> bool {
    let path = format!("/ekLuke/OtakuSoul/releases/download/{tag}/");
    url.scheme() == "https"
        && url.host_str() == Some("github.com")
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
        && url
            .path()
            .strip_prefix(&path)
            .is_some_and(|name| !name.is_empty() && !name.contains('/'))
}

#[cfg(desktop)]
async fn prepare_signed_update(
    webview: &tauri::Webview,
    tag: &str,
    expected: Version,
) -> Result<Option<PreparedForkUpdate>, String> {
    use tauri::Manager;
    use tauri_plugin_updater::UpdaterExt;

    // Leave the native updater completely disabled in unsigned development builds.
    let trusted_key = webview
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|config| config["pubkey"].as_str());
    if trusted_key.is_none_or(|key| key.trim().is_empty()) {
        return Ok(None);
    }

    let endpoint = Url::parse(&format!("{FORK_RELEASES}/download/{tag}/latest.json"))
        .map_err(|e| e.to_string())?;
    let candidate = webview
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| e.to_string())?
        .timeout(Duration::from_secs(8))
        .version_comparator(move |current, release| {
            release.version == expected && release.version.cmp_precedence(&current).is_gt()
        })
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let Some(update) = candidate else {
        return Ok(None);
    };
    if !fork_release_asset(&update.download_url, tag) || update.signature.trim().is_empty() {
        return Err("Update manifest does not describe a signed asset of this fork release".into());
    }
    // Use the exact same native Update resource as the built-in check command, then let
    // Tauri verify the package signature in downloads before the existing installer runs.
    Ok(Some(PreparedForkUpdate {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        raw_json: update.raw_json.clone(),
        rid: webview.resources_table().add(update),
    }))
}

pub async fn check_beta(webview: tauri::Webview) -> Result<BetaCheck, String> {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let current = Version::parse(&current_version).map_err(|e| e.to_string())?;
    let releases = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("OtakuSoul-Desktop-App")
        .build()
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?
        .get(FORK_RELEASE_API)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?
        .json::<Vec<GitHubRelease>>()
        .await
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;

    let Some((latest, release)) = latest_for_beta(releases) else {
        return Ok(BetaCheck {
            info: UpdateInfo {
                current_version,
                latest_version: String::new(),
                has_update: false,
                release_notes: None,
                release_url: FORK_RELEASES.to_string(),
                published_at: None,
            },
            signed_update: None,
        });
    };
    let has_update = latest.cmp_precedence(&current).is_gt();
    let latest_version = latest.to_string();
    #[cfg(desktop)]
    let signed_update = if has_update && release.assets.iter().any(|asset| asset.name == "latest.json")
    {
        prepare_signed_update(&webview, &release.tag_name, latest)
            .await
            .unwrap_or_else(|error| {
                tracing::warn!(%error, "Cannot prepare signed fork update");
                None
            })
    } else {
        None
    };
    #[cfg(not(desktop))]
    let signed_update = {
        let _ = webview;
        None
    };
    Ok(BetaCheck {
        info: UpdateInfo {
            current_version,
            latest_version,
            has_update,
            release_notes: release.body,
            release_url: FORK_RELEASES.to_string(),
            published_at: release.published_at,
        },
        signed_update,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(tag: &str, prerelease: bool, draft: bool) -> GitHubRelease {
        GitHubRelease {
            tag_name: tag.to_string(),
            prerelease,
            draft,
            body: None,
            published_at: None,
            #[cfg(desktop)]
            assets: vec![],
        }
    }

    #[test]
    fn beta_only_accepts_published_canonical_tags() {
        assert_eq!(
            release_version(&release("otaku-win-beta-v0.8.6-beta.10", true, false))
                .unwrap()
                .to_string(),
            "0.8.6-beta.10"
        );
        assert!(release_version(&release("v0.8.6-beta.1", true, false)).is_some());
        for tag in [
            "v0.8.6-dev.1",
            "v0.8.6-beta.01",
            "v0.8.6-beta.alpha",
            "v0.8.6-beta.1/../latest",
            "v0.8.6-beta.1+other",
            "otaku-win-v0.8.6-beta.1",
        ] {
            assert!(release_version(&release(tag, true, false)).is_none(), "{tag}");
        }
        assert!(release_version(&release("v0.8.6-beta.1", false, false)).is_none());
        assert!(release_version(&release("v0.8.6-beta.1", true, true)).is_none());
        assert!(release_version(&release("otaku-win-v0.8.6", false, false)).is_some());
    }

    #[test]
    fn beta_chooses_highest_semver_not_recency_or_lexical_order() {
        let versions = vec![
            release("v0.8.6-beta.2", true, false),
            release("v0.8.6-beta.10", true, false),
            release("otaku-win-v0.8.5", false, false),
        ];
        assert_eq!(latest_for_beta(versions).unwrap().0.to_string(), "0.8.6-beta.10");
        let versions = vec![
            release("v0.8.6-beta.10", true, false),
            release("otaku-win-v0.8.6", false, false),
        ];
        assert_eq!(latest_for_beta(versions).unwrap().0.to_string(), "0.8.6");
        let old = Version::parse("0.8.5").unwrap();
        let current = Version::parse("0.8.6-beta.1").unwrap();
        assert!(!old.cmp_precedence(&current).is_gt());
    }

    #[test]
    fn only_a_download_from_the_selected_fork_release_can_be_installed() {
        let tag = "v0.8.6-beta.1";
        let good = Url::parse(
            "https://github.com/ekLuke/OtakuSoul/releases/download/v0.8.6-beta.1/app.exe",
        )
        .unwrap();
        assert!(fork_release_asset(&good, tag));
        for other in [
            "http://github.com/ekLuke/OtakuSoul/releases/download/v0.8.6-beta.1/app.exe",
            "https://github.com/SnowwhiteOakheart/OtakuSoul/releases/download/v0.8.6-beta.1/app.exe",
            "https://github.com/ekLuke/OtakuSoul/releases/download/v0.8.6-beta.10/app.exe",
            "https://github.com.evil.example/ekLuke/OtakuSoul/releases/download/v0.8.6-beta.1/app.exe",
            "https://github.com/ekLuke/OtakuSoul/releases/download/v0.8.6-beta.1/",
            "https://github.com/ekLuke/OtakuSoul/releases/download/v0.8.6-beta.1/extra/app.exe",
        ] {
            assert!(!fork_release_asset(&Url::parse(other).unwrap(), tag), "{other}");
        }
    }
}
