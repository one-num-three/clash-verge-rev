# Child Safety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a child-safety mode to Clash Verge Rev that prepends a maintained local blocklist for adult, gambling, and high-risk download/phishing domains while allowing parent-managed custom domains.

**Architecture:** Persist the feature in the existing Verge configuration, inject normalized mihomo `DOMAIN-SUFFIX,<domain>,REJECT` rules at the end of the existing configuration enhancement pipeline, and expose a small React page that edits only the feature fields. The subscription files remain untouched; TUN remains the existing coverage mechanism.

**Tech Stack:** Rust 2024, `serde_yaml_ng`, Tauri commands already used by the app, React 19, TypeScript, MUI, i18next, Node test runner.

## Global Constraints

- Use the existing `patch_verge_config` command; do not add a second persistence API.
- Treat `child_safety_enabled` as opt-in and keep old `verge.yaml` files valid when the fields are absent.
- Generate stable rules in category order: adult, gambling, high-risk download/phishing, then custom domains.
- Normalize and validate domains before producing rules; never generate `DOMAIN-SUFFIX` entries for empty values, IP addresses, wildcard syntax, whitespace, or invalid labels.
- Keep the original subscription and existing rule entries intact; only prepend generated rules to a sequence-valued `rules` field.

---

### Task 1: Add the failing Rust rule tests

**Files:**
- Create: `src-tauri/src/enhance/child_safety.rs`
- Modify: `src-tauri/src/enhance/mod.rs:1-10`

**Interfaces:**
- Produces `normalize_domain`, `child_safety_rules`, and `apply_child_safety_rules` for later tasks.

- [ ] **Step 1: Write the failing tests**

Create a test module that imports the three not-yet-defined functions and checks protocol/path normalization, invalid input rejection, category/custom ordering, disabled mode, and preservation of existing rules.

```rust
#[cfg(test)]
mod tests {
    use super::{apply_child_safety_rules, child_safety_rules, normalize_domain};
    use serde_yaml_ng::{Mapping, Value};

    #[test]
    fn normalizes_a_domain_pasted_as_a_url() {
        assert_eq!(normalize_domain(" HTTPS://WWW.Example.com/path "), Some("example.com".into()));
    }

    #[test]
    fn rejects_non_domain_inputs() {
        for value in ["", "127.0.0.1", "*.example.com", "bad domain.com", "-bad.com", "bad-.com"] {
            assert_eq!(normalize_domain(value), None, "{value} should be rejected");
        }
    }

    #[test]
    fn prepends_builtin_and_custom_rules_without_duplicates() {
        let rules = child_safety_rules(true, &[" Custom.Example ".into(), "custom.example".into()]);
        assert!(rules.len() > 20);
        assert!(rules[0].starts_with("DOMAIN-SUFFIX,"));
        assert!(rules.iter().any(|rule| rule == "DOMAIN-SUFFIX,custom.example,REJECT"));
        assert_eq!(rules.iter().filter(|rule| *rule == "DOMAIN-SUFFIX,custom.example,REJECT").count(), 1);
    }

    #[test]
    fn disabled_mode_produces_no_rules() {
        assert!(child_safety_rules(false, &["example.com".into()]).is_empty());
    }

    #[test]
    fn puts_generated_rules_before_existing_rules() {
        let mut config = Mapping::new();
        config.insert("rules".into(), Value::Sequence(vec!["MATCH,DIRECT".into()]));
        let patched = apply_child_safety_rules(config, true, &["example.com".into()]);
        let rules = patched.get("rules").and_then(Value::as_sequence).expect("rules sequence");
        assert_eq!(rules.last().and_then(Value::as_str), Some("MATCH,DIRECT"));
        assert_eq!(rules.iter().filter(|rule| rule.as_str() == Some("DOMAIN-SUFFIX,example.com,REJECT")).count(), 1);
    }
}
```

- [ ] **Step 2: Run the focused test to verify it fails for the missing feature**

Run: `cargo test -p clash-verge enhance::child_safety`

Expected: compilation failure reporting that `normalize_domain`, `child_safety_rules`, and `apply_child_safety_rules` are not defined. This confirms the new tests are exercising a missing implementation.

- [ ] **Step 3: Commit the red tests**

Run: `git add src-tauri/src/enhance/child_safety.rs src-tauri/src/enhance/mod.rs && git commit -m "test: define child safety rule behavior"`

### Task 2: Implement the blocklist and connect it to configuration enhancement

**Files:**
- Modify: `src-tauri/src/enhance/child_safety.rs`
- Modify: `src-tauri/src/enhance/mod.rs`
- Modify: `src-tauri/src/config/verge.rs`
- Modify: `src-tauri/src/feat/config.rs`
- Modify: `src/types/global.d.ts`

**Interfaces:**
- `IVerge.child_safety_enabled: Option<bool>` and `IVerge.child_safety_domains: Option<Vec<String>>` persist the feature.
- `ConfigValues` carries the effective flag and custom domains into `enhance()`.

- [ ] **Step 1: Add the concrete three-category seed list**

Keep the list in `child_safety.rs` as three named slices so it is reviewable and extendable. Include these seed domains:

```rust
const ADULT_DOMAINS: &[&str] = &[
    "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com",
    "youporn.com", "spankbang.com", "tube8.com", "hqporner.com", "beeg.com",
    "eporner.com", "tnaflix.com", "drtuber.com", "nuvid.com", "porn.com",
    "brazzers.com", "chaturbate.com", "cam4.com", "stripchat.com", "livejasmin.com",
    "bongacams.com", "myfreecams.com", "rule34.xxx", "nhentai.net", "hentaihaven.xxx",
];

const GAMBLING_DOMAINS: &[&str] = &[
    "bet365.com", "stake.com", "1xbet.com", "888casino.com", "betway.com",
    "williamhill.com", "bwin.com", "pokerstars.com", "partypoker.com", "unibet.com",
    "betfair.com", "draftkings.com", "fanduel.com", "betmgm.com", "bodog.com",
    "22bet.com", "melbet.com", "linebet.com", "megapari.com", "parimatch.com",
    "ggpoker.com", "888poker.com", "roobet.com", "bc.game", "rollbit.com",
];

const HIGH_RISK_DOMAINS: &[&str] = &[
    "thepiratebay.org", "1337x.to", "torrentgalaxy.to", "yts.mx", "limetorrents.info",
    "fmovies.to", "soap2day.to", "gomovies.sx", "nyaa.si", "kickasstorrents.to",
    "filecr.com", "getintopc.com", "crackwatch.com", "steamunlocked.net", "oceanofgames.com",
    "softonic.com", "uptodown.com", "apkcombo.com", "apkpure.com", "9apps.com",
    "mediafire.com", "4shared.com", "anonfiles.com", "sendspace.com", "zippyshare.com",
];
```

These are seed domains, not a claim of exhaustive internet coverage. The page's custom list is the escape hatch for local additions and false positives can be removed only from the custom list; the built-in list stays intentionally conservative for this first increment.

- [ ] **Step 2: Implement the minimal Rust functions**

Implement `normalize_domain` with lowercase conversion, optional `http://`/`https://` removal, host-only extraction, `www.` removal, dot trimming, IP rejection, and per-label ASCII validation. Implement stable deduplication with a `HashSet`, map each domain to `DOMAIN-SUFFIX,<domain>,REJECT`, and prepend generated string values to an existing YAML `rules` sequence.

- [ ] **Step 3: Integrate effective settings after profile overrides**

Read the two Verge fields in `get_config_values()`, then call:

```rust
let config = apply_child_safety_rules(config, child_safety_enabled, &child_safety_domains);
```

after `process_profile_items`, `enforce_control_plane`, `enforce_dns_ipv6`, and `ensure_lan_bind_address`, but before final proxy-group cleanup and sorting.

- [ ] **Step 4: Run the focused Rust tests**

Run: `cargo test -p clash-verge enhance::child_safety`

Expected: all child-safety tests pass.

- [ ] **Step 5: Commit the backend implementation**

Run: `git add src-tauri/src/enhance/child_safety.rs src-tauri/src/enhance/mod.rs src-tauri/src/config/verge.rs src-tauri/src/feat/config.rs src/types/global.d.ts && git commit -m "feat: add child safety block rules"`

### Task 3: Add a tested frontend domain normalizer

**Files:**
- Create: `src/utils/child-safety.ts`
- Create: `tests/child-safety.test.mjs`

**Interfaces:**
- Produces `normalizeChildSafetyDomain(input: string): string | undefined` for the Kids page.

- [ ] **Step 1: Write the failing Node test**

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeChildSafetyDomain } from '../src/utils/child-safety.ts'

test('normalizes a pasted URL for the kids page', () => {
  assert.equal(normalizeChildSafetyDomain(' https://WWW.Example.com/path '), 'example.com')
})

test('rejects empty, IP, wildcard, and whitespace-containing input', () => {
  for (const value of ['', '127.0.0.1', '*.example.com', 'bad domain.com']) {
    assert.equal(normalizeChildSafetyDomain(value), undefined)
  }
})
```

- [ ] **Step 2: Run the test and verify it fails because the utility is missing**

Run: `node --test tests/child-safety.test.mjs`

Expected: module-not-found failure for `src/utils/child-safety.ts`.

- [ ] **Step 3: Implement the frontend normalizer**

Mirror the Rust validation for immediate feedback, return `undefined` for invalid input, and keep the helper free of React dependencies.

- [ ] **Step 4: Run the Node test**

Run: `node --test tests/child-safety.test.mjs`

Expected: all tests pass.

- [ ] **Step 5: Commit the frontend helper**

Run: `git add src/utils/child-safety.ts tests/child-safety.test.mjs && git commit -m "feat: validate child safety domains in the UI"`

### Task 4: Add the Kids page, navigation, and translations

**Files:**
- Create: `src/pages/kids.tsx`
- Modify: `src/pages/_navigation-meta.ts`
- Modify: `src/pages/_navigation.tsx`
- Modify: `src/services/i18n.ts`
- Create: `src/locales/en/kids.json`
- Create: `src/locales/zh/kids.json`
- Create: `src/locales/ar/kids.json`
- Create: `src/locales/de/kids.json`
- Create: `src/locales/es/kids.json`
- Create: `src/locales/fa/kids.json`
- Create: `src/locales/id/kids.json`
- Create: `src/locales/jp/kids.json`
- Create: `src/locales/ko/kids.json`
- Create: `src/locales/ru/kids.json`
- Create: `src/locales/tr/kids.json`
- Create: `src/locales/tt/kids.json`
- Create: `src/locales/zhtw/kids.json`
- Regenerate: `src/types/generated/i18n-keys.ts`, `src/types/generated/i18n-resources.ts`

**Interfaces:**
- Adds `navigationItems.kids` at `/kids` and keeps all existing navigation items.
- Uses `useVerge()` to read and patch `child_safety_enabled`, `child_safety_domains`, and `enable_tun_mode`.

- [ ] **Step 1: Add the navigation item and route component**

Add a `kids` entry to `_navigation-meta.ts`, import `KidsPage` and a safe existing MUI icon in `_navigation.tsx`, and add it to `navItems`. The router already maps `navItems`, so no separate route table change is needed.

- [ ] **Step 2: Add the Kids page UI**

Build a single responsive page with:

- a large on/off `Switch`;
- an `Alert` when protection is enabled while `enable_tun_mode` is false;
- built-in category summary showing adult, gambling, and high-risk download/phishing categories;
- a text input and add button using `normalizeChildSafetyDomain`;
- a removable list of custom domains;
- optimistic cache updates followed by `patchVerge` and `showNotice` error handling.

Do not mutate or rewrite the active profile file.

- [ ] **Step 3: Add the `kids` translation namespace**

Add complete Chinese and English text. Add the same keys with English fallback text to the other locale directories so lazy section loading never fails for an installed language. Add `kids` to `STARTUP_LANGUAGE_SECTIONS`.

- [ ] **Step 4: Regenerate translation metadata and run the frontend type check**

Run: `pnpm i18n:types && pnpm typecheck`

Expected: generated metadata includes the `kids` namespace and TypeScript reports no errors.

- [ ] **Step 5: Commit the UI**

Run: `git add src/pages src/services/i18n.ts src/locales src/types/generated && git commit -m "feat: add kids protection page"`

### Task 5: Full verification and handoff

**Files:**
- Modify only if verification finds a defect.

- [ ] **Step 1: Run all focused tests**

Run: `cargo test -p clash-verge enhance::child_safety` and `node --test tests/child-safety.test.mjs`.

- [ ] **Step 2: Run the full web checks**

Run: `pnpm typecheck && pnpm web:build`.

- [ ] **Step 3: Run the Rust workspace tests**

Run: `cargo test --workspace`.

- [ ] **Step 4: Inspect the final diff and working tree**

Run: `git diff --check; git status --short; git log -5 --oneline`.

- [ ] **Step 5: Report exact verification results and the three built-in category lists**

Mention that the feature is mihomo rule injection, requires TUN for whole-device coverage, and that the built-in domains are seed coverage supplemented by custom domains.
