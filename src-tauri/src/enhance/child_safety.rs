use serde_yaml_ng::{Mapping, Value};
use std::{collections::HashSet, net::IpAddr};

const ADULT_DOMAINS: &[&str] = &[
    "pornhub.com",
    "xvideos.com",
    "xnxx.com",
    "xhamster.com",
    "redtube.com",
    "youporn.com",
    "spankbang.com",
    "tube8.com",
    "hqporner.com",
    "beeg.com",
    "eporner.com",
    "tnaflix.com",
    "drtuber.com",
    "nuvid.com",
    "porn.com",
    "brazzers.com",
    "chaturbate.com",
    "cam4.com",
    "stripchat.com",
    "livejasmin.com",
    "bongacams.com",
    "myfreecams.com",
    "rule34.xxx",
    "nhentai.net",
    "hentaihaven.xxx",
];

const GAMBLING_DOMAINS: &[&str] = &[
    "bet365.com",
    "stake.com",
    "1xbet.com",
    "888casino.com",
    "betway.com",
    "williamhill.com",
    "bwin.com",
    "pokerstars.com",
    "partypoker.com",
    "unibet.com",
    "betfair.com",
    "draftkings.com",
    "fanduel.com",
    "betmgm.com",
    "bodog.com",
    "22bet.com",
    "melbet.com",
    "linebet.com",
    "megapari.com",
    "parimatch.com",
    "ggpoker.com",
    "888poker.com",
    "roobet.com",
    "bc.game",
    "rollbit.com",
];

const HIGH_RISK_DOMAINS: &[&str] = &[
    "thepiratebay.org",
    "1337x.to",
    "torrentgalaxy.to",
    "yts.mx",
    "limetorrents.info",
    "fmovies.to",
    "soap2day.to",
    "gomovies.sx",
    "nyaa.si",
    "kickasstorrents.to",
    "filecr.com",
    "getintopc.com",
    "crackwatch.com",
    "steamunlocked.net",
    "oceanofgames.com",
    "softonic.com",
    "uptodown.com",
    "apkcombo.com",
    "apkpure.com",
    "9apps.com",
    "mediafire.com",
    "4shared.com",
    "anonfiles.com",
    "sendspace.com",
    "zippyshare.com",
];

pub fn normalize_domain(input: &str) -> Option<String> {
    let mut value = input.trim().to_ascii_lowercase();

    for scheme in ["https://", "http://"] {
        if let Some(rest) = value.strip_prefix(scheme) {
            value = rest.to_owned();
            break;
        }
    }

    let host = value
        .split(['/', '?', '#'])
        .next()
        .unwrap_or_default()
        .trim_matches('.');
    let host = host
        .strip_prefix("www.")
        .unwrap_or(host)
        .trim_matches('.');

    if host.is_empty()
        || host.len() > 253
        || host.parse::<IpAddr>().is_ok()
        || host.split('.').count() < 2
    {
        return None;
    }

    if host.split('.').any(|label| {
        label.is_empty()
            || label.len() > 63
            || label.starts_with('-')
            || label.ends_with('-')
            || !label
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    }) {
        return None;
    }

    Some(host.to_owned())
}

pub fn child_safety_rules(enabled: bool, custom_domains: &[String]) -> Vec<String> {
    if !enabled {
        return Vec::new();
    }

    let mut seen = HashSet::new();
    let mut rules = Vec::with_capacity(
        ADULT_DOMAINS.len()
            + GAMBLING_DOMAINS.len()
            + HIGH_RISK_DOMAINS.len()
            + custom_domains.len(),
    );

    for domain in ADULT_DOMAINS
        .iter()
        .chain(GAMBLING_DOMAINS)
        .chain(HIGH_RISK_DOMAINS)
        .copied()
        .chain(custom_domains.iter().map(|domain| domain.as_str()))
    {
        let Some(domain) = normalize_domain(domain) else {
            continue;
        };
        if seen.insert(domain.clone()) {
            rules.push(format!("DOMAIN-SUFFIX,{domain},REJECT"));
        }
    }

    rules
}

pub fn apply_child_safety_rules(
    mut config: Mapping,
    enabled: bool,
    custom_domains: &[String],
) -> Mapping {
    let generated_rules = child_safety_rules(enabled, custom_domains);
    if generated_rules.is_empty() {
        return config;
    }

    let rules_key = Value::String("rules".into());
    match config.remove(&rules_key) {
        Some(Value::Sequence(existing_rules)) => {
            let mut rules = generated_rules
                .into_iter()
                .map(Value::String)
                .collect::<Vec<_>>();
            rules.extend(existing_rules);
            config.insert(rules_key, Value::Sequence(rules));
        }
        Some(existing_rules) => {
            config.insert(rules_key, existing_rules);
        }
        None => {
            config.insert(
                rules_key,
                Value::Sequence(generated_rules.into_iter().map(Value::String).collect()),
            );
        }
    }

    config
}

#[cfg(test)]
mod tests {
    use super::{apply_child_safety_rules, child_safety_rules, normalize_domain};
    use serde_yaml_ng::{Mapping, Value};

    #[test]
    fn normalizes_a_domain_pasted_as_a_url() {
        assert_eq!(
            normalize_domain(" HTTPS://WWW.Example.com/path "),
            Some("example.com".into())
        );
    }

    #[test]
    fn rejects_non_domain_inputs() {
        for value in [
            "",
            "127.0.0.1",
            "*.example.com",
            "bad domain.com",
            "-bad.com",
            "bad-.com",
        ] {
            assert_eq!(normalize_domain(value), None, "{value} should be rejected");
        }
    }

    #[test]
    fn prepends_builtin_and_custom_rules_without_duplicates() {
        let rules = child_safety_rules(
            true,
            &[" Custom.Example ".into(), "custom.example".into()],
        );
        assert!(rules.len() > 20);
        assert!(rules[0].starts_with("DOMAIN-SUFFIX,"));
        assert!(rules
            .iter()
            .any(|rule| rule == "DOMAIN-SUFFIX,custom.example,REJECT"));
        assert_eq!(
            rules
                .iter()
                .filter(|rule| *rule == "DOMAIN-SUFFIX,custom.example,REJECT")
                .count(),
            1
        );
    }

    #[test]
    fn disabled_mode_produces_no_rules() {
        assert!(child_safety_rules(false, &["example.com".into()]).is_empty());
    }

    #[test]
    fn puts_generated_rules_before_existing_rules() {
        let mut config = Mapping::new();
        config.insert(
            "rules".into(),
            Value::Sequence(vec!["MATCH,DIRECT".into()]),
        );
        let patched = apply_child_safety_rules(config, true, &["example.com".into()]);
        let rules = patched
            .get("rules")
            .and_then(Value::as_sequence)
            .expect("rules sequence");
        assert_eq!(rules.last().and_then(Value::as_str), Some("MATCH,DIRECT"));
        assert_eq!(
            rules
                .iter()
                .filter(|rule| rule.as_str() == Some("DOMAIN-SUFFIX,example.com,REJECT"))
                .count(),
            1
        );
    }
}
