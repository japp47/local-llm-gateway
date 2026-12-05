# Research: oss-direction (distribution, adoptability, license, discovery, maintainer load)

Date: 2026-12-05. Questions from: manager (decision: what a project like this needs before it is
worth listing publicly, and what separates "listed and ignored" from "actually installed").
Companion file (not read, not touched): `research-competitors.md`.

Repo facts already recorded, cited not re-researched: package is MIT, `npx`/`npm i -g`, Node 22+,
`better-sqlite3` native module, Homebrew and a bundled Node runtime explicitly out of scope
(`docs/specs/npm-package.md`); macOS signing/notarization marked "unchecked" (`docs/product-roadmap-3.md`
line 339); gate walk saw the Homebrew-owned npm folder permission problem (`docs/gate-walk.md` line 45).

## Questions
1. Install channel: npx/npm global vs Homebrew vs signed .dmg vs Docker, for developers up to non-technical
   Mac users, late 2026; what comparable projects chose; what macOS signing and notarization require in 2026.
2. What an adoptable repo contains, evidence-based (README, demo, quickstart, LICENSE, CONTRIBUTING, issue
   templates, CI badges, CHANGELOG, releases, security policy, support expectations).
3. License: MIT vs Apache-2.0 vs AGPL-3.0; what comparable projects use; license changes and what followed.
4. Where this audience finds tools in 2025-2026; any published traffic/install shares.
5. Maintainer load of listing publicly; what measurably reduces it.

Narrowing: Q2 asks for "what widely adopted single-maintainer tools have that ignored ones lack". No source
found compares adopted vs ignored repos in a controlled way; what exists is (a) surveys of what users say
they look at, (b) correlational README studies of popular repos, (c) descriptive examples. I label which is which.

---

## Q1: Install channel, and what macOS signing/notarization require in 2026

### Apple signing and notarization (the roadmap's "unchecked" item)

| Finding | Evidence | Source |
| --- | --- | --- |
| Apple Developer Program costs $99 per year; it is the route to distribute Mac apps outside the App Store with a Developer ID certificate and notarization | "$99 annual membership"; Developer ID + notarization named for Mac apps | [Apple Developer Program](https://developer.apple.com/programs/) |
| Certificates and unlimited notarizations are included in the $99; macOS recognises only Apple-issued developer certificates | Summary of Eclectic Light (Howard Oakley, a Mac internals blogger, secondary) | [Eclectic Light, 2026-01-17](https://eclecticlight.co/2026/01/17/whats-happening-with-code-signing-and-future-macos/) |
| Fee waiver exists only for legal entities that are nonprofits, accredited schools or governments; not individuals, sole proprietors or one-person businesses | Apple help page as summarised by search; tied to free distribution | [Apple fee waiver](https://developer.apple.com/support/fee-waiver) |
| A free Apple account cannot notarize; the app still shows as not verified | Tauri docs (framework docs, secondary) | [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/) |
| Notarization flow: Developer ID Application certificate, hardened runtime + secure timestamp, `xcrun notarytool submit --wait`, then `xcrun stapler staple` on the .app/.dmg/.pkg; `altool` is replaced by `notarytool` | Step list from the fetch tool's own knowledge because Apple's page returned only its title. Treat as unverified against Apple's page | [Apple: Notarizing macOS software](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) |
| Sequoia (macOS 15, Aug 2024) removed Control-click to override Gatekeeper for software not signed correctly or notarized; users must use System Settings > Privacy & Security | Apple: users "will no longer be able to Control-click to override" | [Apple Developer News, 2024-08-06](https://developer.apple.com/news/?id=saqachfa) |
| The remaining override is Privacy & Security > "Open Anyway", then Open again; the app is then saved as an exception | Apple's platform-support text | [Apple: Gatekeeper and runtime protection](https://support.apple.com/guide/platform-support/gatekeeper-and-runtime-protection-supbb8762b42/web) |
| Open Anyway is available only for about an hour after the failed launch and needs the login password | Search summary of Apple's Mac User Guide (not opened directly) | [Apple: Open apps safely](https://support.apple.com/en-sg/102445) |
| Tested on macOS 26.6.1 (Aug 2026): completely unsigned and broken-signature apps are blocked in every setting; ad hoc signed + downloaded in a browser (quarantined) under default settings only offers "Move to Trash"; only with "Anywhere" enabled (needs `sudo spctl --master-disable`) can a quarantined ad hoc app run | Author's VM tests; one independent tester, not Apple | [Eclectic Light, 2026-08-11](https://eclecticlight.co/2026/08/11/how-can-you-run-code-that-hasnt-been-notarised/) |
| Same test: a non-quarantined ad hoc signed app opens with no warning in all settings | As above (author did not test curl/terminal downloads) | [Eclectic Light, 2026-08-11](https://eclecticlight.co/2026/08/11/how-can-you-run-code-that-hasnt-been-notarised/) |
| curl, scp and similar Unix tools do not set the quarantine attribute, so Gatekeeper does not assess what they download; Apple DTS says most Unix-y tools do not quarantine | Apple Developer Forums (DTS engineer) as quoted in a search summary; also the reason attackers use it | [Apple Developer Forums thread 666452](https://developer.apple.com/forums/thread/666452) |
| Unsigned code has been blocked on Apple silicon since 2020; ad hoc signature is enough to run locally, and the author sees no announced change to signing/notarization requirements for macOS 27+ | Statement of the blog author as of Jan 2026 | [Eclectic Light, 2026-01-17](https://eclecticlight.co/2026/01/17/whats-happening-with-code-signing-and-future-macos/) |
| Electron docs: apps must be signed, then notarized; enrolment in the Apple Developer Program (annual fee), Xcode and macOS are required; unsigned/ad hoc apps may misbehave with `autoUpdater`, `safeStorage`, login items | Electron docs | [Electron code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing) |
| A report on a developer forum: on macOS 26.3, signed and notarized .app bundles passed Gatekeeper but a .pkg installer was rejected when downloaded from the internet | Forum post via search summary; one report, signal only | [Apple Developer Forums, Gatekeeper tag](https://developer.apple.com/forums/tags/gatekeeper) |

### Install paths compared

| Path | User must already have | What breaks most often (with evidence) | What comparable projects did |
| --- | --- | --- | --- |
| npm global / `npx` | Node (this package needs 22+) and npm | (a) EACCES on global installs: npm's own doc lists fixes (use a Node version manager, change the prefix, or use `npx`). (b) Native module `better-sqlite3`: with no prebuilt binary for the user's Node/platform it falls back to compiling, which needs Python and Xcode command line tools; ABI mismatch errors also appear. | Simon Willison's `llm` ships pip, Homebrew, pipx and uv commands side by side. Aider: `pip install aider-install` then `aider-install`. |
| Homebrew (formula) | Homebrew itself | For homebrew-core: self-submitted projects need at least 90 forks, 90 watchers or 225 stars (standard: 30/30/75), repo older than 30 days, and a stable immutable tagged release. Own tap works without those (`homebrew-<name>` repo, `brew tap user/repo`), but Homebrew 6.0.0 (2026-06-11) says third-party taps must now be explicitly trusted before their Ruby code runs, adding a step. | Ollama lists Homebrew only under "Package managers", not as its macOS install path. `llm` has a Homebrew badge/command. |
| Homebrew (cask, i.e. ships a .app/.dmg) | Homebrew | Casks that fail Gatekeeper checks were deprecated in Homebrew 5.0.0 and "on track to be disabled in September 2026" (6.0.0 post); acceptable-cask policy says apps must pass Gatekeeper and must not require it to be bypassed. So an unsigned/un-notarized app is not an acceptable cask. | Not applicable to CLI-only tools. |
| Signed, notarized .dmg or .app | macOS version the app supports | Needs the $99/yr account, signing every nested binary with hardened runtime, notarization (not verified here for Node + native modules: see Unchecked). Unsigned: blocked as above. | Ollama: `Ollama.dmg` plus `curl -fsSL https://ollama.com/install.sh \| sh`; the script downloads `Ollama-darwin.zip`, replaces `/Applications/Ollama.app`, symlinks `/usr/local/bin/ollama`, may use sudo. LM Studio: Apple Silicon `.dmg`, macOS 14.0+, 16 GB+ RAM recommended. AnythingLLM and Open WebUI also offer desktop apps. |
| Docker | Docker Desktop (a paid subscription is required for companies of 250+ employees or over $10M revenue; Personal tier is $0) | On macOS, Docker containers run in a Linux VM with no Metal GPU passthrough, so Ollama inside Docker on a Mac runs CPU-only; the usual workaround is native Ollama plus a container reaching `host.docker.internal:11434`. Open WebUI's docs call Docker "officially supported and recommended for most users" and also list pip/uv (Python 3.11 or 3.12, not 3.13), Helm and a desktop app. | Open WebUI: Docker one-liner as the primary path. |

Sources for the table: [npm EACCES doc](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally), [better-sqlite3 issue 1027](https://www.github.com/WiseLibs/better-sqlite3/issues/1027) (one of several build-failure reports; signal), [Homebrew Package Acceptance Policy](https://docs.brew.sh/Package-Acceptance-Policy), [Homebrew Taps](https://docs.brew.sh/Taps), [Homebrew 6.0.0](https://brew.sh/2026/06/11/homebrew-6.0.0/), [Homebrew Deprecating, Disabling and Removing](https://docs.brew.sh/Deprecating-Disabling-and-Removing), [Ollama install.sh](https://raw.githubusercontent.com/ollama/ollama/main/scripts/install.sh), [Ollama README](https://github.com/ollama/ollama), [LM Studio system requirements](https://lmstudio.ai/docs/app/system-requirements), [Open WebUI quick start](https://docs.openwebui.com/getting-started/quick-start/), [Docker pricing FAQ](https://www.docker.com/pricing/faq), [Docker Model Runner vllm-metal post](https://www.docker.com/blog/docker-model-runner-vllm-metal-macos/) (Docker's own statement that Metal needs direct hardware access, no GPU passthrough in containers), [simonw/llm README](https://raw.githubusercontent.com/simonw/llm/main/README.md), [Aider README](https://raw.githubusercontent.com/Aider-AI/aider/main/README.md), [Node.js releases](https://nodejs.org/en/about/previous-releases) (Node 22, 24 and 26 are all listed as LTS on 2026-12-05).

What it means for us: the facts say a terminal-launched Node tool (npm, curl, Homebrew formula) is not assessed by Gatekeeper, while a downloaded .dmg/.app on current macOS needs Developer ID + notarization to be openable by a non-technical person ($99/yr plus signing work); an unsigned download is a dead end on Apple silicon. Docker on a Mac loses GPU acceleration. The "no terminal" goal in `CLAUDE.md` (Phase 1b) therefore implies the paid Apple account; the "developers first" path does not.

Unchecked:
- Apple's notarization page did not load as text; the step list above is from the fetch tool's own knowledge, not Apple's text.
- Whether Homebrew actually disabled non-passing casks on 2026-09-01: only pre-September sources found.
- Whether npm-installed code (including the `better-sqlite3` `.node` file) is never quarantined: inferred from the curl statement, not tested.
- What notarization needs for an app that bundles a Node runtime and a native module (nested binaries, entitlements): not researched.
- Open WebUI's and Ollama's stated reasons for their channels: not found; only the channels themselves are confirmed.
- Docker no-GPU-on-Mac: Docker's own blog plus forum/blog signals; Ollama's docs did not address macOS.

---

## Q2: What a repo needs to be adoptable

| Finding | Evidence | Source |
| --- | --- | --- |
| GitHub's community profile checklist for public repos covers: README, code of conduct, LICENSE, CONTRIBUTING, issue templates (in `.github/ISSUE_TEMPLATE`, valid YAML) | Checklist items | [GitHub: community profiles](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/about-community-profiles-for-public-repositories) |
| GitHub says a README should answer: what the project does, why it is useful, how to get started, where to get help, who maintains it | GitHub docs | [GitHub: About READMEs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) |
| Open Source Guides: every project should have a license, README, contributing guidelines and code of conduct; "You must include a license" | GitHub-run guide | [Open Source Guides: Starting a project](https://opensource.guide/starting-a-project/) |
| Users: 64% say a license is very important when deciding to use a project; security 86%, stability 88%; 93% see incomplete or outdated documentation | GitHub Open Source Survey 2017 (5,500 random respondents from 3,800 projects; old) | [Open Source Survey 2017](https://opensourcesurvey.org/2017/), [InfoQ summary](https://www.infoq.com/news/2017/06/github-survey-open-source) |
| Library selection survey (115 developers, 2020): share rating a factor highly influential: usability 55%, documentation 51%, license 45%, active maintenance 44%, popularity 30%, community 30% | Study of selecting libraries, not end-user apps | [Larios Vargas et al., ESEC/FSE 2020](https://ar5iv.labs.arxiv.org/html/2005.12574) |
| README study of 393 random repos (4,226 sections): "what" and "how" content is common; many READMEs lack purpose and status | Annotation study | [Prana et al.](https://arxiv.org/abs/1802.06997) |
| README study of 1,950 READMEs across ten languages: READMEs of popular projects are well organised with lists and images; those with contribution guidelines and references associate with higher popularity | Correlation, not cause | [Venigalla and Chimalakonda](https://arxiv.org/abs/2206.10772) |
| An unmeasured claim: one blog table says 89% of 10K+ star repos have a screenshot/GIF vs 12% of <10 star repos | No method or source given; do not rely | [DEV Community post](https://dev.to/0012303/i-analyzed-10000-github-readmes-the-top-repos-all-do-this-596n) (blog, signal) |
| Badges appear in 46% of npm packages; maintainers (580 surveyed) use them as quality signals; the effect of badges on adoption was not established in what I could read | ICSE 2018 student paper | [Trockman et al.](https://par.nsf.gov/servlets/purl/10063054) |
| Install sections change often: 400 repos, 1,163 README commits touching installation text (pre-install, install, post-install, help, presentation, external links) | Study of README commits | [Installation instruction changes](https://arxiv.org/abs/2312.03250) |
| Example of structure, Aider (50.4k stars, Apache-2.0): logo, one-line tagline, screencast image, five badges, nine linked features, a 14-line Getting Started with two install commands, docs links, Discord, 30+ attributed user quotes | README read 2026-12-05 | [Aider README](https://raw.githubusercontent.com/Aider-AI/aider/main/README.md), [repo](https://github.com/Aider-AI/aider) |
| Example, Ollama (189k stars, MIT): README order is logo, tagline, Download (macOS, Windows, Linux, Docker), Get started (one command), REST API examples, integrations list | README read 2026-12-05 | [Ollama](https://github.com/ollama/ollama) |
| Example, `llm`: badges (PyPI, changelog, tests, license, Discord, Homebrew), short description, four install commands, quick start, docs index | README read 2026-12-05 | [simonw/llm README](https://raw.githubusercontent.com/simonw/llm/main/README.md) |
| Tagged releases are a gate for third-party listings: awesome-selfhosted requires a tagged release whose first release is over 4 months old, active maintenance (no activity for 6-12 months may be removed), working install instructions, FOSS license; Homebrew core requires an immutable stable tag | Contributing rules | [awesome-selfhosted-data CONTRIBUTING](https://raw.githubusercontent.com/awesome-selfhosted/awesome-selfhosted-data/master/CONTRIBUTING.md), [Homebrew Acceptable Formulae](https://docs.brew.sh/Acceptable-Formulae) |
| SECURITY.md is surfaced in the repo's Security tab and should state supported versions and how to report a vulnerability | GitHub docs | [GitHub: security policy](https://docs.github.com/en/code-security/getting-started/adding-a-security-policy-to-your-repository) |
| Aider's repo root showed CONTRIBUTING.md but no SECURITY file in the listing I read; so a popular tool does not need every item | One observation | [Aider repo](https://github.com/Aider-AI/aider) |

What it means for us: the confirmed gates are concrete and cheap (LICENSE, README that answers what/why/start/help/who, tagged releases, working install text). Beyond those, the research shows association with popularity (images, lists, contribution guidelines) but no controlled evidence that demo GIFs, CI badges or a CHANGELOG cause installs. The one user-side number is that documentation (51%) and ease of use (55%) matter more than popularity (30%) when people choose a library, from a library-selection survey, not for end-user apps.

Unchecked: whether Aider is a single-maintainer project (not verified; do not use it as a "single-maintainer" example without checking); whether any of these examples include CHANGELOG/issue templates (not opened); effect of demo GIFs (no reliable measure found); "zero-star share of GitHub": a search summary claimed 80% of ~17M repos have no stars but the cited paper (arXiv 1606.04984) does not state it, so it is unconfirmed.

---

## Q3: License choice

### What each license says (facts from choosealicense.com, not legal advice)

| License | Permissions / conditions | Notes relevant to adopting at work, contributions, hosted version | Source |
| --- | --- | --- | --- |
| MIT | Commercial use, distribution, modification, private use; only condition is keeping copyright and license notice; no liability or warranty | No patent grant or trademark clause in the text summary | [MIT](https://choosealicense.com/licenses/mit/) |
| Apache-2.0 | Same permissions; conditions: keep notices, mark changed files; explicit patent grant from each contributor (ends if the licensee sues over patents on the work); no trademark rights granted | Patent grant is the substantive difference from MIT | [Apache-2.0](https://choosealicense.com/licenses/apache-2.0/) |
| AGPL-3.0 | Same permissions; conditions: disclose complete source of modifications; if you run a modified version as a network service you must offer its source to remote users (section 13); larger works are licensed under the same license | Google's open source policy says AGPL code "MUST NOT be used at Google", citing network provisions; the 2017 survey found 64% say a license is very important to use a project | [AGPL-3.0](https://choosealicense.com/licenses/agpl-3.0/), [Google AGPL policy](https://opensource.google/documentation/reference/using/agpl-policy), [Open Source Survey 2017](https://opensourcesurvey.org/2017/) |

Contributions and a later paid/hosted offer:
- On GitHub, contributions to a repo with a license notice are licensed under the same terms ("inbound=outbound"); a separate agreement such as a CLA supersedes it ([GitHub Terms of Service, D.6](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)). Consequence stated by the facts: relicensing code later needs the copyright holders' permission, and outside contributors hold copyright in their contributions unless a CLA says otherwise. (The second half is my reading of D.6, not a quote; check with a lawyer.)
- Open WebUI required a CLA for contributions after v0.6.5 when it changed its license ([Open WebUI license page](https://docs.openwebui.com/license/); CLA detail from a search summary).
- A licence that is permissive (MIT/Apache) does not stop anyone, including the owner, from offering a hosted version; AGPL obliges anyone who modifies and hosts to publish their changes, and the copyright holder can dual-license (AnythingLLM and Redis show hosted/paid and AGPL options respectively below).

### What comparable projects use (read 2026-12-05)

| Project | License | Facts | Source |
| --- | --- | --- | --- |
| Ollama | MIT | 189k stars | [GitHub](https://github.com/ollama/ollama) |
| AnythingLLM | MIT | 68.9k stars; desktop apps, Docker, and a "Hosted Instance" link (paid, price not confirmed) | [GitHub](https://github.com/Mintplex-Labs/anything-llm) |
| LibreChat | MIT | 47.9k stars; Docker Compose, Helm | [GitHub](https://github.com/danny-avila/LibreChat) |
| Jan | Apache-2.0 now; LICENSE history: Sep-Oct 2023 changed to AGPL, 2025-05-20 commit "Jan's code is now under the Apache license" (shipped in 0.6.0); Aug 2025 LICENSE became a short notice requesting (not requiring) attribution, so GitHub labels it "Other" | 46.5k stars. A reddit post from the project reportedly said AGPL made it hard for companies to use it (secondary, not opened) | [LICENSE history](https://github.com/janhq/jan/commits/dev/LICENSE), [LICENSE](https://raw.githubusercontent.com/janhq/jan/dev/LICENSE), [Jan README](https://github.com/janhq/jan) |
| Open WebUI | Pure BSD-3 up to and including v0.6.5; from v0.6.6 (2025-04-19) "Open WebUI License": BSD-3 plus a clause forbidding altering or removing Open WebUI branding unless 50 or fewer users in 30 days, a contributor permission, an enterprise license, or an academic exemption; not OSI-approved per one source; CLA required after v0.6.5 | 160.3k stars. A Nixpkgs maintainer commit marks it non-free over concerns about the relicensing; r/opensource thread "Open WebUI is no longer open source" (signal); other users said they were fine with it. Enterprise license sells white-labeling, SLA, LTS | [Open WebUI license](https://docs.openwebui.com/license/), [Open WebUI repo](https://github.com/open-webui/open-webui), [Nixpkgs commit](https://code.ornl.gov/nix/nixpkgs/-/commit/ac3ae15f554aadd84e29c7c0a73b9fa54f568721), [Open WebUI enterprise](https://docs.openwebui.com/enterprise) |

Other relicensing outcomes (not local-AI):
- Elasticsearch/OpenSearch, Redis/Valkey, Terraform/OpenTofu: each change to a more restrictive license produced a fork; an academic comparison found the forks have more organizational diversity than the originals, especially under a neutral foundation. Elastic added AGPL as an option in Aug 2024 and Redis added AGPL for Redis 8 (announced 2025-05-01); HashiCorp did not reverse. The companies continued; the changes disrupted dependent users. ([arXiv 2411.04739](https://arxiv.org/abs/2411.04739), [The Register, 2025-05-01](https://www.theregister.com/2025/05/01/redis_returns_to_open_source/), [The Register, 2025-02-24](https://www.theregister.com/2025/02/24/open_source_licensing/))
- Three of the four named local-AI projects chose a permissive license (MIT x3: Ollama, AnythingLLM, LibreChat); the fourth, Jan, moved from AGPL to Apache-2.0; Open WebUI moved from BSD-3 to BSD-3 with a branding clause. None of the five uses AGPL today per the pages read.

What it means for us: the facts available are the license texts, what peers chose, and what happened when licenses were tightened (forks, community objections) or loosened (Jan, reportedly for company adoption). The repo is already MIT and none has been published under another license. Changing from MIT to something stricter later is possible only for code the owner holds copyright in or has CLA rights to; whether that is acceptable is a legal and owner question, outside this research.

Unchecked: Open WebUI's licence before the BSD-3 period (a Nixpkgs note says MIT to modified BSD-3; the project's page says BSD-3 up to v0.6.5): conflict unresolved. Jan's reason for the change rests on a secondary Reddit summary. Date discrepancy on Open WebUI's first branded release (2025-04-19 per project vs 2025-05-05 per one timeline). Whether any of these projects have a trademark policy: not researched. AnythingLLM hosted price: not confirmed.

---

## Q4: Where this audience finds tools (2025-2026)

| Finding | Evidence | Source |
| --- | --- | --- |
| No published dataset found that gives the share of traffic or installs of local-AI tools by source (Reddit, HN, YouTube, GitHub, Awesome lists) | Searches returned only adjacent surveys | (absence; see Unchecked) |
| Open WebUI paper (founder is author and discloses a conflict of interest): Jan 2025 snapshot, 57k+ stars, 13M+ package downloads, 320 unique contributors; 533 user-generated posts about it after keyword filtering: LinkedIn 165, Twitter 147, YouTube 129, Reddit 115, Medium 99, Hacker News 24, mostly tutorials, demos, testimonials; discovery described as GitHub, Discord, Reddit, YouTube tutorials, blogs. These count posts, not traffic or installs | Single project, company-authored | [Open WebUI paper, arXiv 2510.02546](https://arxiv.org/html/2510.02546v1) |
| Stack Overflow Developer Survey 2025: 15.3% of respondents said they used Ollama regularly in the past year; community platform use: Stack Overflow 84.2%, GitHub 66.9%, YouTube 60.5%, Reddit 53.7%, Discord 38.9% (these are platform uses, not discovery of tools) | Large survey, general developers | [Stack Overflow 2025](https://survey.stackoverflow.co/2025/technology) |
| Hacker News effect on GitHub stars, AI/LLM tools: 138 launches (2024-2025) gained on average 121 stars in 24 h, 189 in 48 h, 289 in a week; the "Show HN" tag gave no statistical advantage; posting time mattered; single-author preprint, small sample | arXiv Nov 2025 | [Launch-Day Diffusion](https://arxiv.org/abs/2511.04453v1) |
| 2,195 HN stories about AI GitHub projects (1,814 repos): at least 19% of AI developers promoted on HN; repos then showed a significant increase in forks, stars and contributors | ICSME 2025 paper | [Meakpaiboonwattana et al.](https://arxiv.org/abs/2506.12643) |
| 100 popular GitHub projects (2019): the most common promotion channels were Twitter, user meetings and blogs, and HN was important | Older, general projects | [Borges et al.](https://arxiv.org/abs/1908.04219) |
| Ollama's README has a "Community Integrations" section with about 40 chat UI entries (web ~16, desktop ~24); the instruction is "Open a pull request" | README read 2026-12-05 | [Ollama README](https://raw.githubusercontent.com/ollama/ollama/main/README.md) |
| awesome-selfhosted: FOSS only, runs on your own server, tagged release over 4 months old, no libraries/SDKs, no CLI/desktop apps that depend on a separate sync server | Contributing rules | [awesome-selfhosted-data](https://raw.githubusercontent.com/awesome-selfhosted/awesome-selfhosted-data/master/CONTRIBUTING.md) |
| r/LocalLLaMA: about 300,000 members (one secondary write-up); rules were tightened with karma minimums and a stricter self-promotion rule (Rule 4) against low-effort marketing; wiki text says 10 karma to comment, 5 subreddit karma to post (may be stale) | Secondary and wiki; signal | [LocalLLaMA wiki mirror](https://r.datuan.dev/r/LocalLLaMA/wiki/index), [ai-radar.it](https://ai-radar.it/article/qualita-e-controllo-le-nuove-regole-di-r-localllama-migliorano-il-dibattito) |
| Local LLM use is a minority: 7% of 1,963 US tech workers (Q1 2025) used local LLMs | Rethink Priorities survey via search summary | [Rethink Priorities](https://rethinkpriorities.org/research-area/adoption-llms-tech-workers/) |

What it means for us: there is evidence that an HN post produces a short star spike, and that peers list themselves through pull requests to Ollama's README and Awesome lists; there is no evidence on what share of installs (as opposed to stars) any channel produces. Stars and installs are different things, and both HN studies measure stars.

Unchecked: install share by channel for any local-AI tool; YouTube's effect (only post counts in the Open WebUI paper); GitHub Topics and npm search ranking (the GitHub topics doc and npm search doc gave nothing usable); current r/LocalLLaMA member count and exact Rule 4 wording; whether stars convert to installs (not studied in what I found).

---

## Q5: Maintainer load

| Finding | Evidence | Source |
| --- | --- | --- |
| Surveys of maintainers (Tidelift 2024, 400+ respondents): 60% unpaid; 61% of unpaid maintainers are solo; almost 60% say they have quit or considered quitting a project; almost half solo (the quit figure is second-hand via SonarSource) | Tidelift survey, mid-2024 | [Tidelift via DEV](https://dev.to/tidelift/60-of-maintainers-are-still-not-paid-for-their-work-35jo), [SonarSource summary](https://www.sonarsource.com/resources/library/open-source-maintainers/) |
| Users' top complaints in 2017 (GitHub survey): incomplete or confusing documentation >90%, unresponsiveness ~80% | InfoQ report of GitHub survey | [InfoQ](https://www.infoq.com/news/2017/06/github-survey-open-source) |
| GitHub (2026-02-12): generative AI means "the cost to create has dropped but the cost to review has not"; shipped repo-level controls to disable PRs or limit them to collaborators, pinned issue comments, banners against "+1" comments, temporary interaction limits; exploring requiring a linked issue before a PR | GitHub blog | [GitHub blog](https://blog.github.com/open-source/maintainers/welcome-to-the-eternal-september-of-open-source-heres-what-we-plan-to-do-for-maintainers/) |
| GitHub pull-request limits (June 2026) cap open PRs from users without write access; October 2026 added exemption rules and counting drafts; GitHub's own post gave no measured reduction | Changelog and blog (no numbers) | [GitHub blog](https://blog.github.com/open-source/maintainers/how-pull-request-limits-are-cutting-down-the-noise/), [changelog 2026-10-28](https://github.blog/changelog/2026-10-28-pull-request-limits-exempt-contributors-by-age-or-history) |
| curl ended its bug bounty at end of Jan 2026 after AI-generated reports; report volume rose to eight times normal in one week in mid-2025 and roughly 20% of submissions were low-quality AI reports by Stenberg's count. This is a very large project, not a comparator for a small one | News coverage of the maintainer's posts (primary blog not opened) | [The Register, 2026-01-21](https://www.theregister.com/2026/01/21/curl_ends_bug_bounty/) |
| Issue templates: study of 100 projects and 1.9M issues, template-using projects had much shorter resolution times (381 to 103 days mean) and fewer comments; YAML-form templates further reduced resolution time and reopenings; correlation only; 99 of 100 projects use templates | TOSEM 2024 paper via summary | [Sülün et al., TOSEM 2024](https://repository.bilkent.edu.tr/items/a0c0b7c6-621e-4ca8-b17f-2843dfa072bf) |
| Open Source Guides advise: write the vision in the README to avoid scope creep, say no framed on fit and close unwanted contributions promptly, publish how much time you can give, use templates, list what you will and won't take on in the README | GitHub guides | [Best practices](https://opensource.guide/best-practices/), [Maintaining balance](https://opensource.guide/maintaining-balance-for-open-source-maintainers/) |
| GitHub config for routing: `.github/ISSUE_TEMPLATE/config.yml` with `blank_issues_enabled: false` and a `contact_links` entry pointing to Discussions; issue forms are in public preview | GitHub docs | [Configuring issue templates](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/configuring-issue-templates-for-your-repository) |
| Ghostty routes all bug reports and feature requests through GitHub Discussions first; maintainers convert confirmed ones to Issues; HN commenters doubted it fully cuts reading load (signal) | Project help page via search summary | [Ghostty help](https://ghostty.org/docs/help) |
| AnythingLLM's CONTRIBUTING states explicit limits: PRs need a linked issue, new features need prior maintainer approval or are "closed without review", dependency-bump PRs closed, merge is at their discretion, security issues go to a private channel, tests required | Project file read 2026-12-05 | [AnythingLLM CONTRIBUTING](https://github.com/Mintplex-Labs/anything-llm/blob/master/CONTRIBUTING.md) |
| Scale reference for local-AI UIs: Open WebUI showed 257 open issues and 50 open PRs at 160k stars (snapshot of GitHub page; closed counts unknown) | Page read 2026-12-05 | [Open WebUI](https://github.com/open-webui/open-webui) |

What it means for us: the cost grows with exposure and is now partly driven by AI-generated submissions; GitHub itself offers per-repo switches (disable or limit PRs, interaction limits, issue forms routing to Discussions). Measured evidence that any one mechanism cuts load is thin: only the issue-template correlation exists, and GitHub reports no numbers for PR limits. The rest (scope statement, "not supported" lists, Discussions-first) are practices maintainers use and guides recommend, not measured results.

Unchecked: any study measuring issue volume per star or per install; whether Discussions-first reduces total maintainer time (only HN comments); the Tidelift "quit or considered quitting" figure against the original PDF; the curl primary blog post; GitHub changelog dates (one outlet gave a conflicting date).

---

## Summary for the product and architect roles
- No source says what makes a listed project get installed; evidence is correlational. Users say usability (55%) and documentation (51%) matter more than popularity (30%) when choosing a library (2020 survey, library selection). Peers' READMEs lead with install and a first command (Ollama, Aider, `llm`).
- macOS: a downloaded unsigned app is blocked on Apple silicon; ad hoc signed ones can only be run by a user enabling "Anywhere" with a terminal command (tested on 26.6.1, Aug 2026). Developer ID + notarization costs $99/yr; no fee waiver for individuals. Terminal paths (npm, curl, Homebrew formula) are not assessed by Gatekeeper (curl/scp documented by Apple DTS; npm is inferred).
- Gates for third-party listings are concrete: Homebrew core needs 225+ stars for a self-submitted project and a stable tag; awesome-selfhosted needs a tagged release over 4 months old and FOSS license; Ollama's README accepts a PR for its integrations list; Homebrew casks must pass Gatekeeper (deprecation date Sept 2026; whether enforced is unchecked).
- License: the local-AI peers are MIT (Ollama, AnythingLLM, LibreChat) or Apache-2.0 (Jan, moved from AGPL in 2025); Open WebUI added a branding clause plus CLA in April 2025 and drew objections. Google bans AGPL internally. Relicensing later depends on contributor rights (GitHub's inbound=outbound unless a CLA exists).
- Discovery: an HN launch gave AI tools about 121 stars in 24 h on average (138 launches, preprint); no data on installs by channel exists in what I found.
- Maintainer load: 61% of unpaid maintainers are solo; GitHub added disable-PR / PR-limit / interaction-limit controls in 2026; issue templates correlate with faster resolution; no measured results for scope statements or "not supported" lists.
- Stayed unchecked: notarization for a Node + native-module bundle; install share by channel; adopted vs ignored controlled comparison; whether Homebrew disabled failing casks after 2026-09-01.

## Sources
- [Apple Developer Program](https://developer.apple.com/programs/): $99/yr, Developer ID, notarization
- [Apple fee waiver](https://developer.apple.com/support/fee-waiver): eligibility (search summary)
- [Apple Developer News 2024-08-06](https://developer.apple.com/news/?id=saqachfa): Sequoia Gatekeeper change
- [Apple Gatekeeper and runtime protection](https://support.apple.com/guide/platform-support/gatekeeper-and-runtime-protection-supbb8762b42/web): Open Anyway
- [Apple Open apps safely](https://support.apple.com/en-sg/102445): Open Anyway timing (search summary)
- [Apple notarizing page](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution): title only loaded
- [Apple Developer Forums 666452](https://developer.apple.com/forums/thread/666452): quarantine and curl (search summary)
- [Eclectic Light 2026-01-17](https://eclecticlight.co/2026/01/17/whats-happening-with-code-signing-and-future-macos/) and [2026-08-11](https://eclecticlight.co/2026/08/11/how-can-you-run-code-that-hasnt-been-notarised/): macOS 26 behavior
- [Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/), [Electron code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing): signing requirements
- [Homebrew Package Acceptance Policy](https://docs.brew.sh/Package-Acceptance-Policy), [Acceptable Formulae](https://docs.brew.sh/Acceptable-Formulae), [Taps](https://docs.brew.sh/Taps), [6.0.0](https://brew.sh/2026/06/11/homebrew-6.0.0/), [Deprecating, Disabling and Removing](https://docs.brew.sh/Deprecating-Disabling-and-Removing)
- [Ollama repo](https://github.com/ollama/ollama), [Ollama install.sh](https://raw.githubusercontent.com/ollama/ollama/main/scripts/install.sh), [Ollama README raw](https://raw.githubusercontent.com/ollama/ollama/main/README.md)
- [Open WebUI quick start](https://docs.openwebui.com/getting-started/quick-start/), [license](https://docs.openwebui.com/license/), [enterprise](https://docs.openwebui.com/enterprise), [repo](https://github.com/open-webui/open-webui), [paper](https://arxiv.org/html/2510.02546v1)
- [LM Studio requirements](https://lmstudio.ai/docs/app/system-requirements), [Docker pricing FAQ](https://www.docker.com/pricing/faq), [Docker vllm-metal post](https://www.docker.com/blog/docker-model-runner-vllm-metal-macos/)
- [npm EACCES doc](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally), [better-sqlite3 issue 1027](https://www.github.com/WiseLibs/better-sqlite3/issues/1027), [Node.js releases](https://nodejs.org/en/about/previous-releases)
- [GitHub community profiles](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/about-community-profiles-for-public-repositories), [About READMEs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes), [security policy](https://docs.github.com/en/code-security/getting-started/adding-a-security-policy-to-your-repository), [issue template config](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/configuring-issue-templates-for-your-repository), [GitHub ToS](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)
- [Open Source Guides: starting](https://opensource.guide/starting-a-project/), [best practices](https://opensource.guide/best-practices/), [maintaining balance](https://opensource.guide/maintaining-balance-for-open-source-maintainers/)
- [Open Source Survey 2017](https://opensourcesurvey.org/2017/), [InfoQ summary](https://www.infoq.com/news/2017/06/github-survey-open-source)
- [Larios Vargas et al. 2020](https://ar5iv.labs.arxiv.org/html/2005.12574), [Prana et al.](https://arxiv.org/abs/1802.06997), [Venigalla and Chimalakonda](https://arxiv.org/abs/2206.10772), [Trockman et al.](https://par.nsf.gov/servlets/purl/10063054), [install instruction changes](https://arxiv.org/abs/2312.03250)
- [Aider README](https://raw.githubusercontent.com/Aider-AI/aider/main/README.md), [simonw/llm README](https://raw.githubusercontent.com/simonw/llm/main/README.md)
- [choosealicense: MIT](https://choosealicense.com/licenses/mit/), [Apache-2.0](https://choosealicense.com/licenses/apache-2.0/), [AGPL-3.0](https://choosealicense.com/licenses/agpl-3.0/), [Google AGPL policy](https://opensource.google/documentation/reference/using/agpl-policy)
- [Jan LICENSE history](https://github.com/janhq/jan/commits/dev/LICENSE), [AnythingLLM repo](https://github.com/Mintplex-Labs/anything-llm), [LibreChat repo](https://github.com/danny-avila/LibreChat)
- [arXiv 2411.04739 relicensing study](https://arxiv.org/abs/2411.04739), [The Register 2025-05-01](https://www.theregister.com/2025/05/01/redis_returns_to_open_source/), [The Register 2025-02-24](https://www.theregister.com/2025/02/24/open_source_licensing/)
- [Launch-Day Diffusion](https://arxiv.org/abs/2511.04453v1), [Meakpaiboonwattana et al.](https://arxiv.org/abs/2506.12643), [Borges et al.](https://arxiv.org/abs/1908.04219), [Stack Overflow 2025](https://survey.stackoverflow.co/2025/technology), [awesome-selfhosted-data](https://raw.githubusercontent.com/awesome-selfhosted/awesome-selfhosted-data/master/CONTRIBUTING.md)
- [Tidelift via DEV](https://dev.to/tidelift/60-of-maintainers-are-still-not-paid-for-their-work-35jo), [SonarSource summary](https://www.sonarsource.com/resources/library/open-source-maintainers/), [Linux Foundation maintainer lessons](https://www.linuxfoundation.org/blog/lessons-from-maintainers-of-the-worlds-most-critical-software)
- [GitHub blog 2026-02-12](https://blog.github.com/open-source/maintainers/welcome-to-the-eternal-september-of-open-source-heres-what-we-plan-to-do-for-maintainers/), [PR limits post](https://blog.github.com/open-source/maintainers/how-pull-request-limits-are-cutting-down-the-noise/), [The Register curl 2026-01-21](https://www.theregister.com/2026/01/21/curl_ends_bug_bounty/), [Sülün et al. TOSEM 2024](https://repository.bilkent.edu.tr/items/a0c0b7c6-621e-4ca8-b17f-2843dfa072bf), [Ghostty help](https://ghostty.org/docs/help), [AnythingLLM CONTRIBUTING](https://github.com/Mintplex-Labs/anything-llm/blob/master/CONTRIBUTING.md)
