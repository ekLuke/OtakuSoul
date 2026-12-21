use serde::{Deserialize, Serialize};
use std::time::Duration;
use ts_rs::TS;

const FORK_RELEASE_API: &str = "https://api.github.com/repos/ekLuke/OtakuSoul/releases/latest";
const FORK_RELEASES: &str = "https://github.com/ekLuke/OtakuSoul/releases";

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_notes: Option<String>,
    pub release_url: String,
    pub published_at: Option<String>,
}

#[derive(Deserialize)]
struct GitHubReleaseResponse {
    tag_name: String,
    body: Option<String>,
    published_at: Option<String>,
}

pub async fn check_for_app_updates() -> Result<UpdateInfo, String> {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("OtakuSoul-Desktop-App")
        .build()
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;

    let response = client
        .get(FORK_RELEASE_API)
        .send()
        .await
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;

    // GitHub returns 404 when a public repository has no published release.
    // Do not pretend the installed version is the latest when nothing was published.
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(UpdateInfo {
            current_version,
            latest_version: String::new(),
            has_update: false,
            release_notes: None,
            release_url: FORK_RELEASES.to_string(),
            published_at: None,
        });
    }

    let release = response
        .error_for_status()
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?
        .json::<GitHubReleaseResponse>()
        .await
        .map_err(|e| crate::err!("backend.common.httpClient", error = e))?;
    let latest_version = release
        .tag_name
        .strip_prefix("otaku-win-v")
        .or_else(|| release.tag_name.strip_prefix('v'))
        .unwrap_or(&release.tag_name)
        .to_string();
    let has_update = is_version_newer(&latest_version, &current_version);

    Ok(UpdateInfo {
        current_version,
        latest_version,
        has_update,
        release_notes: release.body,
        release_url: FORK_RELEASES.to_string(),
        published_at: release.published_at,
    })
}

fn is_version_newer(latest: &str, current: &str) -> bool {
    let parse_semver = |s: &str| -> Vec<u32> {
        s.split('.')
            .map(|part| {
                part.chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect::<String>()
            })
            .filter_map(|part| part.parse::<u32>().ok())
            .collect()
    };

    let l = parse_semver(latest);
    let c = parse_semver(current);

    if l.len() >= 3 && c.len() >= 3 {
        if l[0] > c[0] {
            return true;
        }
        if l[0] == c[0] && l[1] > c[1] {
            return true;
        }
        if l[0] == c[0] && l[1] == c[1] && l[2] > c[2] {
            return true;
        }
    }
    false
}
