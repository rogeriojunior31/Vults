//! Community skill packs (SPEC-7c): a fixed catalog, each pack pinned to one commit and each file
//! to its SHA-256, so what installs is exactly what was reviewed here. Only text comes in: a
//! skill's `SKILL.md` and the `.md` references beside it, never a pack's scripts, hooks or plugin
//! manifests. Each file is one GET the app's network gate admits first (`gate::SKILL_PACKS`).
use sha2::{Digest, Sha256};

/// One file at the pack's commit, and the SHA-256 it must have.
#[derive(Debug, Clone, Copy)]
pub struct PackFile {
    pub path: &'static str,
    pub sha256: &'static str,
}

/// One skill of a pack: its folder's name, its text, the references beside it.
#[derive(Debug, Clone, Copy)]
pub struct PackSkill {
    pub name: &'static str,
    pub text: PackFile,
    /// `(file name, file)`: the name it keeps beside `SKILL.md`.
    pub files: &'static [(&'static str, PackFile)],
}

#[derive(Debug, Clone, Copy)]
pub struct Pack {
    pub id: &'static str,
    pub title: &'static str,
    pub author: &'static str,
    /// `owner/repo` on GitHub.
    pub repo: &'static str,
    pub commit: &'static str,
    /// The SPDX id of its license.
    pub license: &'static str,
    pub license_file: PackFile,
    /// Kept with the skills where the license asks (Apache-2.0).
    pub notice: Option<PackFile>,
    pub skills: &'static [PackSkill],
}

impl Pack {
    pub fn home(&self) -> String {
        format!("https://github.com/{}/tree/{}", self.repo, self.commit)
    }

    /// Every file it installs from: the license first, then each skill's.
    pub fn files(&self) -> impl Iterator<Item = PackFile> + '_ {
        std::iter::once(self.license_file).chain(self.notice).chain(
            self.skills
                .iter()
                .flat_map(|s| std::iter::once(s.text).chain(s.files.iter().map(|(_, f)| *f))),
        )
    }
}

const fn f(path: &'static str, sha256: &'static str) -> PackFile {
    PackFile { path, sha256 }
}

const fn skill(name: &'static str, text: PackFile) -> PackSkill {
    PackSkill {
        name,
        text,
        files: &[],
    }
}

/// The packs Vults offers. Left out on purpose: skills that run scripts or ship hooks, ones that
/// publish to an issue tracker on their own, and ones that call skills the pack does not bring.
pub const PACKS: [Pack; 4] = [
    Pack {
        id: "ponytail",
        title: "Ponytail",
        author: "Dietrich Gebert",
        repo: "DietrichGebert/ponytail",
        commit: "ebd8654c2c627f721eb8f9c0d1bd4090a29f9e10",
        license: "MIT",
        license_file: f(
            "LICENSE",
            "fb1bc6909ac3ef82d5c22106e32ef682b0cff66788fa915fb9b53b15c9d2f3ab",
        ),
        notice: None,
        skills: &[
            skill(
                "ponytail",
                f(
                    "skills/ponytail/SKILL.md",
                    "9badd22a32e19cb884e46dfa8d3aae82bb81dfa5484105b8b4f0262df823a509",
                ),
            ),
            skill(
                "ponytail-review",
                f(
                    "skills/ponytail-review/SKILL.md",
                    "33fe4ebe22a460924e5d4a261e223df22e409cc94ab76182bee9fb91a3ef022e",
                ),
            ),
            skill(
                "ponytail-audit",
                f(
                    "skills/ponytail-audit/SKILL.md",
                    "2b3223a02c386d1263e1b08343cb8eb3a53e444cdafb1d79e26c8ec2a8fcad28",
                ),
            ),
            skill(
                "ponytail-debt",
                f(
                    "skills/ponytail-debt/SKILL.md",
                    "b5ec2762f6ba8c4af9ea7173aa6c9f91b88655a25e43f9de0264f6ce8722b25f",
                ),
            ),
        ],
    },
    Pack {
        id: "mattpocock",
        title: "Matt Pocock's skills",
        author: "Matt Pocock",
        repo: "mattpocock/skills",
        commit: "f72828b1963140a33111a18bb3c4c64ebac305bc",
        license: "MIT",
        license_file: f(
            "LICENSE",
            "0e7ac423bf2c6e223b7c5b156f8cf72da49d748e56a1641402c31f22ad07dbb5",
        ),
        notice: None,
        skills: &[
            PackSkill {
                name: "tdd",
                text: f(
                    "skills/engineering/tdd/SKILL.md",
                    "5505d25bbaa8fc14a79e4d20163936958992a2995b7f1dd1d6197edc9ed722e0",
                ),
                files: &[
                    (
                        "mocking.md",
                        f(
                            "skills/engineering/tdd/mocking.md",
                            "3ceb807fdf4a47d6a93d4d9a891e5ba6d362a6247bd08adc451feebfc17361ef",
                        ),
                    ),
                    (
                        "tests.md",
                        f(
                            "skills/engineering/tdd/tests.md",
                            "859f9e592c188fda4fc7277dd180e4ce9c7a2e13f6efe1f6f29eccc9d28c106a",
                        ),
                    ),
                ],
            },
            skill(
                "code-review",
                f(
                    "skills/engineering/code-review/SKILL.md",
                    "034f9ad06a221478f76139f907727782a4f30514142838136761c7b5446bb06d",
                ),
            ),
            PackSkill {
                name: "prototype",
                text: f(
                    "skills/engineering/prototype/SKILL.md",
                    "04a5df3294f0af9d45607555c356cb80853ae13c6e93cfa5eb7eb8f8e22aff7a",
                ),
                files: &[
                    (
                        "LOGIC.md",
                        f(
                            "skills/engineering/prototype/LOGIC.md",
                            "f61c7d249e786a79ef289018901c348271e1798dd0b0bc5607b5c6f4d4a01ab9",
                        ),
                    ),
                    (
                        "UI.md",
                        f(
                            "skills/engineering/prototype/UI.md",
                            "723211e878acbc7b6ff09755263f3295cde724ba902ff0064da41eed51d45ad3",
                        ),
                    ),
                ],
            },
            skill(
                "research",
                f(
                    "skills/engineering/research/SKILL.md",
                    "1f629e18ab899412683bc6a1c4efb4339999e27c2fdac328f26ee10a8c031d33",
                ),
            ),
            PackSkill {
                name: "domain-modeling",
                text: f(
                    "skills/engineering/domain-modeling/SKILL.md",
                    "d0ad21ef16c6d77ef309b24916c4a0fa38f54fed61b9ec07d31e6f26ac967092",
                ),
                files: &[
                    (
                        "ADR-FORMAT.md",
                        f(
                            "skills/engineering/domain-modeling/ADR-FORMAT.md",
                            "76f8be226ec34c6dbc298f6cdecade75f012b30001ff13cf0ca3a620761656b4",
                        ),
                    ),
                    (
                        "GLOSSARY-FORMAT.md",
                        f(
                            "skills/engineering/domain-modeling/GLOSSARY-FORMAT.md",
                            "479bb4d9cae0ef5cca8fa23ffb5ed5b1b93b41490878315551ceb0c727146cb6",
                        ),
                    ),
                ],
            },
        ],
    },
    Pack {
        id: "superpowers",
        title: "Superpowers",
        author: "Jesse Vincent",
        repo: "obra/superpowers",
        commit: "22f0b463e7a5e579904dd6211a520321035526f7",
        license: "MIT",
        license_file: f(
            "LICENSE",
            "a37e0e9697144819e1d965176ac4ae5bc3fa02d11e7812036bbcadf6dafe2400",
        ),
        notice: None,
        skills: &[
            PackSkill {
                name: "systematic-debugging",
                text: f(
                    "skills/systematic-debugging/SKILL.md",
                    "51c6435d98c83c42c96ba7c35725a0b2c376cd487fb1a4e6bd0ddbe7e33ef202",
                ),
                files: &[
                    (
                        "root-cause-tracing.md",
                        f(
                            "skills/systematic-debugging/root-cause-tracing.md",
                            "75b933b6a8c40bdb2031b10f21654395b56ec6ab6bc7b018c18d3fe57aeb7fb8",
                        ),
                    ),
                    (
                        "defense-in-depth.md",
                        f(
                            "skills/systematic-debugging/defense-in-depth.md",
                            "1e175fb86fc357e58c6aebf5441e481e1b7868b4380c0456b63a17eefbd18ba7",
                        ),
                    ),
                    (
                        "condition-based-waiting.md",
                        f(
                            "skills/systematic-debugging/condition-based-waiting.md",
                            "e89fec8400d6cd50f43407cec9fab50976ba4d55d0ec2eb51c0bd68036b54c26",
                        ),
                    ),
                ],
            },
            PackSkill {
                name: "test-driven-development",
                text: f(
                    "skills/test-driven-development/SKILL.md",
                    "64b03fce4aee5a97a93160cea8111f3ba13a17b7c001db4bd5836d67fd10705d",
                ),
                files: &[(
                    "writing-good-tests.md",
                    f(
                        "skills/test-driven-development/writing-good-tests.md",
                        "51471c853306ff92ca8bb41dcaea05f31c0e46b03651f8f3c99754b7172f4ae1",
                    ),
                )],
            },
            skill(
                "verification-before-completion",
                f(
                    "skills/verification-before-completion/SKILL.md",
                    "2befe7fc55bcadaa3d97dd9e8efeb633d2561c0ebe74c5a8b17c4d9e7e4520b3",
                ),
            ),
            skill(
                "receiving-code-review",
                f(
                    "skills/receiving-code-review/SKILL.md",
                    "091df1629510af1b92fc4abd6f96732ebedb4cb2c0f3457e8f2740b0504a2438",
                ),
            ),
        ],
    },
    Pack {
        id: "caveman",
        title: "Caveman",
        author: "Julius Brussee",
        repo: "JuliusBrussee/caveman",
        commit: "c1b12c1771c2314a7f2ea0ec7d503f50e323f6c4",
        license: "Apache-2.0",
        license_file: f(
            "LICENSE",
            "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
        ),
        notice: Some(f(
            "NOTICE",
            "14a6f7ba4406a876c904dd2a167cd4f05d348cb3e53af2a3c5164b724ba7c129",
        )),
        skills: &[
            skill(
                "caveman",
                f(
                    "skills/caveman/SKILL.md",
                    "415d43518f2b1a9498c15a445d4657117b129ee5e81b19454ce348439cc6672b",
                ),
            ),
            skill(
                "caveman-review",
                f(
                    "skills/caveman-review/SKILL.md",
                    "599330563f19b5c59c3efddffcd7e8d9098b74c29817ab422ccd3253b103fcb8",
                ),
            ),
            skill(
                "caveman-commit",
                f(
                    "skills/caveman-commit/SKILL.md",
                    "c788a282fc75b981b421dfdad5d84ea7f83f946c126daa39cfc7d3f97845e193",
                ),
            ),
        ],
    },
];

pub fn pack(id: &str) -> Option<&'static Pack> {
    PACKS.iter().find(|p| p.id == id)
}

/// The largest file a pack may bring; the catalog's are well under it.
const MAX_FILE: usize = 64 * 1024;

/// One file of `pack`, checked against its SHA-256 before anything uses it.
pub async fn fetch(pack: &Pack, file: PackFile) -> Result<String, String> {
    let url = format!(
        "https://raw.githubusercontent.com/{}/{}/{}",
        pack.repo, pack.commit, file.path
    );
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|_| "unavailable")?;
    let mut response = client
        .get(url)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| "unavailable")?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "unavailable")? {
        if chunk.len() > MAX_FILE.saturating_sub(bytes.len()) {
            return Err("mismatch".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    verify(file, bytes)
}

/// The text of a file whose bytes have its SHA-256; anything else is refused.
pub fn verify(file: PackFile, bytes: Vec<u8>) -> Result<String, String> {
    let digest = Sha256::digest(&bytes);
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    if hex != file.sha256 {
        return Err("mismatch".into());
    }
    String::from_utf8(bytes).map_err(|_| "mismatch".into())
}

/// A skill as its `SKILL.md` describes it: the description in its frontmatter, a title from its
/// first heading, and the text after the frontmatter. Other fields (`argument-hint`,
/// `disable-model-invocation`…) are left out: Vults writes its own frontmatter.
#[derive(Debug, PartialEq, Eq)]
pub struct Parsed {
    pub title: String,
    pub about: String,
    pub content: String,
}

pub fn parse(name: &str, text: &str) -> Parsed {
    let text = text.replace("\r\n", "\n");
    let (front, body) = match text
        .strip_prefix("---\n")
        .and_then(|rest| rest.split_once("\n---"))
    {
        Some((front, rest)) => (
            front.to_owned(),
            rest.split_once('\n').map_or("", |(_, b)| b).to_owned(),
        ),
        None => (String::new(), text.clone()),
    };
    let about = field(&front, "description");
    let content = body.trim().to_owned();
    let title = content
        .lines()
        .find_map(|l| l.strip_prefix("# "))
        .map(|t| capitalized(t.trim()))
        .filter(|t| !t.is_empty() && t.len() <= 120)
        .unwrap_or_else(|| capitalized(&name.replace('-', " ")));
    Parsed {
        title,
        about: clip(&about, 1024),
        content,
    }
}

/// A frontmatter field: plain, quoted, or folded (`>`, `|`) over the indented lines below it.
fn field(front: &str, key: &str) -> String {
    let mut lines = front.lines();
    let prefix = format!("{key}:");
    while let Some(line) = lines.next() {
        let Some(value) = line.strip_prefix(&prefix) else {
            continue;
        };
        let value = value.trim();
        if matches!(value, ">" | "|" | ">-" | "|-" | ">+" | "|+") {
            let folded: Vec<&str> = lines
                .take_while(|l| l.starts_with(' ') || l.starts_with('\t') || l.is_empty())
                .map(str::trim)
                .collect();
            return folded.join(" ").split_whitespace().collect::<Vec<_>>().join(" ");
        }
        let unquoted = value
            .strip_prefix('"')
            .and_then(|v| v.strip_suffix('"'))
            .or_else(|| value.strip_prefix('\'').and_then(|v| v.strip_suffix('\'')))
            .unwrap_or(value);
        return unquoted.replace("\\\"", "\"");
    }
    String::new()
}

/// A title starts with a capital: `caveman` reads `Caveman`.
fn capitalized(text: &str) -> String {
    let mut chars = text.chars();
    chars
        .next()
        .map(|c| c.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

fn clip(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_owned();
    }
    let mut end = max - 3;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}...", &text[..end])
}

#[cfg(test)]
#[path = "skill_packs_tests.rs"]
mod tests;
