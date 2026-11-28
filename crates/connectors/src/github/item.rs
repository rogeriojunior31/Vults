//! One issue or pull request as the Nest's detail pane reads it: who opened it, its labels and
//! assignees, its description, reactions, the items it links, and its timeline a page at a time,
//! newest first. Read-only; every write stays a prepared, clicked, audited one.

use serde_json::{Value, json};

use super::{Error, bounded_text, gh_error, graphql, plain_repo};

/// The timeline's page: enough to read an item at once, small enough to stay quick.
const TIMELINE_PAGE: u32 = 30;
/// GitHub's answer for one page, bounded before it is parsed.
const MAX_DETAIL_BYTES: usize = 2 * 1024 * 1024;
/// A description or a comment past this is cut, and says so.
const MAX_BODY: usize = 64 * 1024;
const MAX_COMMENT: usize = 16 * 1024;

const TIMELINE_EVENTS: &str = r#"
        __typename
        ... on IssueComment { createdAt body url author { login } }
        ... on LabeledEvent { createdAt actor { login } label { name color } }
        ... on UnlabeledEvent { createdAt actor { login } label { name color } }
        ... on ClosedEvent { createdAt actor { login } }
        ... on ReopenedEvent { createdAt actor { login } }
        ... on AssignedEvent { createdAt actor { login } assignee { ... on User { login } ... on Bot { login } } }
        ... on UnassignedEvent { createdAt actor { login } assignee { ... on User { login } ... on Bot { login } } }
        ... on RenamedTitleEvent { createdAt actor { login } previousTitle currentTitle }
        ... on CrossReferencedEvent { createdAt actor { login } source {
          ... on Issue { number title url repository { nameWithOwner } }
          ... on PullRequest { number title url repository { nameWithOwner } }
        } }"#;
const PR_EVENTS: &str = r#"
        ... on PullRequestReview { createdAt state body url author { login } }
        ... on PullRequestCommit { commit { oid messageHeadline committedDate author { user { login } } } }
        ... on MergedEvent { createdAt actor { login } }
        ... on ReviewRequestedEvent { createdAt actor { login } requestedReviewer { ... on User { login } ... on Team { name } } }
        ... on ReadyForReviewEvent { createdAt actor { login } }
        ... on ConvertToDraftEvent { createdAt actor { login } }
        ... on HeadRefForcePushedEvent { createdAt actor { login } }"#;

fn query() -> String {
    let common = r#"number title body url state createdAt updatedAt
        author { login url }
        labels(first: 20) { nodes { name color } }
        assignees(first: 10) { nodes { login } }
        reactionGroups { content reactors { totalCount } }"#;
    format!(
        r#"query($owner: String!, $name: String!, $number: Int!, $before: String) {{
  repository(owner: $owner, name: $name) {{
    nameWithOwner
    issueOrPullRequest(number: $number) {{
      __typename
      ... on Issue {{
        {common}
        closedByPullRequestsReferences(first: 10) {{ nodes {{ number title url state repository {{ nameWithOwner }} }} }}
        timelineItems(last: {TIMELINE_PAGE}, before: $before) {{
          totalCount pageInfo {{ hasPreviousPage startCursor }}
          nodes {{ {TIMELINE_EVENTS} }}
        }}
      }}
      ... on PullRequest {{
        {common}
        isDraft baseRefName headRefName additions deletions changedFiles reviewDecision
        closingIssuesReferences(first: 10) {{ nodes {{ number title url state repository {{ nameWithOwner }} }} }}
        timelineItems(last: {TIMELINE_PAGE}, before: $before) {{
          totalCount pageInfo {{ hasPreviousPage startCursor }}
          nodes {{ {TIMELINE_EVENTS} {PR_EVENTS} }}
        }}
      }}
    }}
  }}
}}"#
    )
}

/// Reads one issue or pull request, with the timeline page before `before` (the newest when none).
pub async fn item_detail(repository: &str, number: u32, before: Option<&str>) -> Result<Value, Error> {
    let (owner, name) = repository
        .split_once('/')
        .filter(|_| plain_repo(repository))
        .ok_or_else(|| Error::Other("Use a GitHub repository in owner/name form.".into()))?;
    if number == 0 || number > i32::MAX as u32 {
        return Err(Error::Other(
            "Issue or pull request number must be positive.".into(),
        ));
    }
    if before.is_some_and(|c| c.is_empty() || c.len() > 512 || c.chars().any(char::is_control)) {
        return Err(Error::Other("The GitHub timeline cursor is invalid.".into()));
    }
    let number = number.to_string();
    let mut variables = vec![
        ("owner", owner, false),
        ("name", name, false),
        ("number", number.as_str(), true),
    ];
    if let Some(cursor) = before {
        variables.push(("before", cursor, false));
    }
    let (success, stdout, stderr) = graphql(&query(), &variables, MAX_DETAIL_BYTES).await?;
    detail_answer(success, &stdout, &stderr)
}

fn login(v: &Value) -> Option<String> {
    v["login"].as_str().map(str::to_owned)
}

fn text(v: &Value, max: usize) -> Value {
    let (body, cut) = bounded_text(v.as_str().unwrap_or(""), max);
    json!({ "text": body, "cut": cut })
}

fn label(v: &Value) -> Option<Value> {
    let name = v["name"].as_str()?;
    // A color is six hex digits from GitHub; anything else draws as the neutral chip.
    let color = v["color"]
        .as_str()
        .filter(|c| c.len() == 6 && c.chars().all(|ch| ch.is_ascii_hexdigit()));
    Some(json!({ "name": name, "color": color }))
}

fn reference(v: &Value) -> Option<Value> {
    Some(json!({
        "number": v["number"].as_u64()?,
        "title": v["title"].as_str()?,
        "url": v["url"].as_str()?,
        "state": v["state"].as_str().map(str::to_lowercase),
        "repository": v["repository"]["nameWithOwner"].as_str()?,
    }))
}

/// One timeline item, flattened for the pane; an item GitHub left out (no access) is skipped.
fn event(v: &Value) -> Option<Value> {
    let at = v["createdAt"].as_str();
    let actor = login(&v["actor"]);
    Some(match v["__typename"].as_str()? {
        "IssueComment" => {
            json!({ "kind": "comment", "at": at?, "actor": login(&v["author"]), "body": text(&v["body"], MAX_COMMENT), "url": v["url"] })
        }
        "PullRequestReview" => json!({
            "kind": "review", "at": at?, "actor": login(&v["author"]),
            "state": v["state"].as_str().map(str::to_lowercase), "body": text(&v["body"], MAX_COMMENT), "url": v["url"],
        }),
        "LabeledEvent" => {
            json!({ "kind": "labeled", "at": at?, "actor": actor, "label": label(&v["label"])? })
        }
        "UnlabeledEvent" => {
            json!({ "kind": "unlabeled", "at": at?, "actor": actor, "label": label(&v["label"])? })
        }
        "ClosedEvent" => json!({ "kind": "closed", "at": at?, "actor": actor }),
        "ReopenedEvent" => json!({ "kind": "reopened", "at": at?, "actor": actor }),
        "MergedEvent" => json!({ "kind": "merged", "at": at?, "actor": actor }),
        "ReadyForReviewEvent" => json!({ "kind": "ready", "at": at?, "actor": actor }),
        "ConvertToDraftEvent" => json!({ "kind": "draft", "at": at?, "actor": actor }),
        "HeadRefForcePushedEvent" => json!({ "kind": "force-pushed", "at": at?, "actor": actor }),
        "AssignedEvent" => {
            json!({ "kind": "assigned", "at": at?, "actor": actor, "who": login(&v["assignee"]) })
        }
        "UnassignedEvent" => {
            json!({ "kind": "unassigned", "at": at?, "actor": actor, "who": login(&v["assignee"]) })
        }
        "ReviewRequestedEvent" => json!({
            "kind": "review-requested", "at": at?, "actor": actor,
            "who": login(&v["requestedReviewer"]).or_else(|| v["requestedReviewer"]["name"].as_str().map(str::to_owned)),
        }),
        "RenamedTitleEvent" => {
            json!({ "kind": "renamed", "at": at?, "actor": actor, "from": v["previousTitle"], "to": v["currentTitle"] })
        }
        "CrossReferencedEvent" => {
            json!({ "kind": "referenced", "at": at?, "actor": actor, "source": reference(&v["source"])? })
        }
        "PullRequestCommit" => {
            let commit = &v["commit"];
            json!({
                "kind": "commit", "at": commit["committedDate"].as_str()?,
                "actor": login(&commit["author"]["user"]),
                "oid": commit["oid"].as_str()?, "headline": commit["messageHeadline"],
            })
        }
        _ => return None,
    })
}

fn detail_answer(success: bool, stdout: &[u8], stderr: &[u8]) -> Result<Value, Error> {
    if !success {
        return Err(gh_error(false, stderr));
    }
    let data: Value = serde_json::from_slice(stdout).map_err(|_| gh_error(success, stderr))?;
    if data["errors"].as_array().is_some_and(|e| !e.is_empty()) {
        return Err(Error::Partial(
            "GitHub returned part of this item; check your access to the repository and try again.".into(),
        ));
    }
    let repo = &data["data"]["repository"];
    let item = &repo["issueOrPullRequest"];
    let pr = item["__typename"] == "PullRequest";
    let (Some(repository), Some(number), Some(title), Some(url), Some(state)) = (
        repo["nameWithOwner"].as_str(),
        item["number"].as_u64(),
        item["title"].as_str(),
        item["url"].as_str(),
        item["state"].as_str(),
    ) else {
        return Err(Error::Other(
            "GitHub could not find that issue or pull request, or your account cannot read it.".into(),
        ));
    };
    let timeline = &item["timelineItems"];
    let page = &timeline["pageInfo"];
    // Newest last from GitHub; the pane reads newest last too, with *Load older* above.
    let events: Vec<Value> = timeline["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(event)
        .collect();
    let older = (page["hasPreviousPage"] == true)
        .then(|| page["startCursor"].as_str())
        .flatten()
        .filter(|c| !c.is_empty() && c.len() <= 512);
    let linked = if pr {
        &item["closingIssuesReferences"]
    } else {
        &item["closedByPullRequestsReferences"]
    };
    let reactions: Vec<Value> = item["reactionGroups"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|g| {
            let count = g["reactors"]["totalCount"].as_u64().filter(|n| *n > 0)?;
            Some(json!({ "content": g["content"].as_str()?, "count": count }))
        })
        .collect();
    Ok(json!({
        "kind": if pr { "pr" } else { "issue" },
        "repository": repository,
        "number": number,
        "title": title,
        "url": url,
        "state": state.to_lowercase(),
        "draft": item["isDraft"] == true,
        "author": login(&item["author"]),
        "createdAt": item["createdAt"],
        "updatedAt": item["updatedAt"],
        "body": text(&item["body"], MAX_BODY),
        "labels": item["labels"]["nodes"].as_array().into_iter().flatten().filter_map(label).collect::<Vec<_>>(),
        "assignees": item["assignees"]["nodes"].as_array().into_iter().flatten().filter_map(login).collect::<Vec<_>>(),
        "reactions": reactions,
        "linked": linked["nodes"].as_array().into_iter().flatten().filter_map(reference).collect::<Vec<_>>(),
        "pr": pr.then(|| json!({
            "base": item["baseRefName"], "head": item["headRefName"],
            "additions": item["additions"], "deletions": item["deletions"], "changedFiles": item["changedFiles"],
            "reviewDecision": item["reviewDecision"].as_str().map(str::to_lowercase),
        })),
        "timeline": { "total": timeline["totalCount"], "events": events, "older": older },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(item: Value) -> Result<Value, Error> {
        let body =
            json!({ "data": { "repository": { "nameWithOwner": "o/r", "issueOrPullRequest": item } } });
        detail_answer(true, body.to_string().as_bytes(), b"")
    }

    #[test]
    fn an_issue_reads_as_the_pane_shows_it() {
        let got = answer(json!({
            "__typename": "Issue", "number": 7, "title": "Crash", "url": "https://github.com/o/r/issues/7",
            "state": "OPEN", "createdAt": "2026-11-01T00:00:00Z", "updatedAt": "2026-11-02T00:00:00Z",
            "body": "**steps**", "author": { "login": "ana" },
            "labels": { "nodes": [{ "name": "bug", "color": "d73a4a" }, { "name": "odd", "color": "<script>" }] },
            "assignees": { "nodes": [{ "login": "bia" }] },
            "reactionGroups": [{ "content": "THUMBS_UP", "reactors": { "totalCount": 3 } }, { "content": "HEART", "reactors": { "totalCount": 0 } }],
            "closedByPullRequestsReferences": { "nodes": [{ "number": 9, "title": "Fix", "url": "u", "state": "OPEN", "repository": { "nameWithOwner": "o/r" } }] },
            "timelineItems": { "totalCount": 40, "pageInfo": { "hasPreviousPage": true, "startCursor": "c1" }, "nodes": [
                { "__typename": "LabeledEvent", "createdAt": "t1", "actor": { "login": "ana" }, "label": { "name": "bug", "color": "d73a4a" } },
                { "__typename": "IssueComment", "createdAt": "t2", "body": "same here", "url": "c", "author": { "login": "caio" } },
                { "__typename": "SomethingNew", "createdAt": "t3" },
                { "__typename": "CrossReferencedEvent", "createdAt": "t4", "actor": null, "source": {} }
            ] }
        })).unwrap();
        assert_eq!(got["kind"], "issue");
        assert_eq!(got["state"], "open");
        assert_eq!(
            got["labels"][1]["color"],
            Value::Null,
            "a color that is not hex is dropped"
        );
        assert_eq!(
            got["reactions"].as_array().unwrap().len(),
            1,
            "an empty reaction is not shown"
        );
        assert_eq!(got["linked"][0]["number"], 9);
        let events = got["timeline"]["events"].as_array().unwrap();
        assert_eq!(events.len(), 2, "unknown and unreadable events are skipped");
        assert_eq!(events[1]["kind"], "comment");
        assert_eq!(got["timeline"]["older"], "c1");
    }

    #[test]
    fn a_pull_request_carries_its_branches_and_reviews() {
        let got = answer(json!({
            "__typename": "PullRequest", "number": 3, "title": "Add", "url": "u", "state": "MERGED", "isDraft": false,
            "body": "", "author": { "login": "ana" }, "labels": { "nodes": [] }, "assignees": { "nodes": [] }, "reactionGroups": [],
            "baseRefName": "main", "headRefName": "feat", "additions": 10, "deletions": 2, "changedFiles": 1, "reviewDecision": "APPROVED",
            "closingIssuesReferences": { "nodes": [] },
            "timelineItems": { "totalCount": 2, "pageInfo": { "hasPreviousPage": false, "startCursor": "x" }, "nodes": [
                { "__typename": "PullRequestReview", "createdAt": "t1", "state": "APPROVED", "body": "ok", "url": "r", "author": { "login": "bia" } },
                { "__typename": "MergedEvent", "createdAt": "t2", "actor": { "login": "ana" } }
            ] }
        })).unwrap();
        assert_eq!(got["kind"], "pr");
        assert_eq!(got["pr"]["reviewDecision"], "approved");
        assert_eq!(got["timeline"]["events"][0]["state"], "approved");
        assert_eq!(got["timeline"]["older"], Value::Null, "no older page");
    }

    #[test]
    fn a_long_body_is_cut_and_says_so() {
        let got = answer(json!({
            "__typename": "Issue", "number": 1, "title": "t", "url": "u", "state": "CLOSED", "body": "x".repeat(MAX_BODY + 10),
            "labels": { "nodes": [] }, "assignees": { "nodes": [] }, "reactionGroups": [],
            "closedByPullRequestsReferences": { "nodes": [] },
            "timelineItems": { "totalCount": 0, "pageInfo": { "hasPreviousPage": false }, "nodes": [] }
        })).unwrap();
        assert_eq!(got["body"]["cut"], true);
        assert_eq!(got["body"]["text"].as_str().unwrap().len(), MAX_BODY);
    }

    #[test]
    fn a_missing_item_or_partial_answer_is_an_error() {
        assert!(answer(Value::Null).is_err());
        let partial = json!({ "data": null, "errors": [{ "message": "no" }] });
        assert!(matches!(
            detail_answer(true, partial.to_string().as_bytes(), b""),
            Err(Error::Partial(_))
        ));
    }

    #[tokio::test]
    async fn bad_input_is_refused_before_any_request() {
        assert!(item_detail("not a repo", 1, None).await.is_err());
        assert!(item_detail("o/r", 0, None).await.is_err());
        assert!(item_detail("o/r", 1, Some("bad\ncursor")).await.is_err());
    }
}

#[cfg(test)]
mod live {
    /// A real read through `gh`, for a person checking the query: `cargo test -p vults-connectors
    /// live_item_detail -- --ignored --nocapture` with `VULTS_LIVE_ITEM=owner/name#n`.
    #[tokio::test]
    #[ignore]
    async fn live_item_detail() {
        let spec = std::env::var("VULTS_LIVE_ITEM").expect("VULTS_LIVE_ITEM=owner/name#n");
        let (repo, n) = spec.split_once('#').unwrap();
        let got = super::item_detail(repo, n.parse().unwrap(), None).await.unwrap();
        let events = got["timeline"]["events"].as_array().unwrap();
        println!(
            "{} #{} {} labels={} events={} older={}",
            got["kind"],
            got["number"],
            got["state"],
            got["labels"],
            events.len(),
            got["timeline"]["older"]
        );
        for e in events.iter().take(6) {
            println!("  {} {}", e["kind"], e["at"]);
        }
    }
}
