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
        isDraft baseRefName headRefName headRefOid additions deletions changedFiles reviewDecision
        reviewThreads(first: 30) {{ totalCount nodes {{ id isResolved isOutdated path line
          comments(first: 5) {{ totalCount nodes {{ body createdAt url author {{ login }} }} }} }} }}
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

/// A review thread: where it sits, whether it is settled, and its first comments.
fn thread(v: &Value) -> Option<Value> {
    let comments: Vec<Value> = v["comments"]["nodes"]
        .as_array()?
        .iter()
        .filter_map(|c| {
            Some(json!({ "actor": login(&c["author"]), "at": c["createdAt"].as_str()?, "body": text(&c["body"], MAX_COMMENT), "url": c["url"] }))
        })
        .collect();
    Some(json!({
        "id": v["id"],
        "path": v["path"].as_str()?,
        "line": v["line"].as_u64(),
        "resolved": v["isResolved"] == true,
        "outdated": v["isOutdated"] == true,
        "comments": comments,
        "more": v["comments"]["totalCount"].as_u64().unwrap_or(0).saturating_sub(5),
    }))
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
            "headOid": item["headRefOid"],
            "threads": item["reviewThreads"]["nodes"].as_array().into_iter().flatten().filter_map(thread).collect::<Vec<_>>(),
            "threadsTotal": item["reviewThreads"]["totalCount"],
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
            "baseRefName": "main", "headRefName": "feat", "headRefOid": "abc1234def",
            "reviewThreads": { "totalCount": 1, "nodes": [{ "isResolved": false, "isOutdated": false, "path": "src/a.rs", "line": 12,
                "comments": { "totalCount": 1, "nodes": [{ "body": "why?", "createdAt": "t", "url": "c", "author": { "login": "bia" } }] } }] },
            "additions": 10, "deletions": 2, "changedFiles": 1, "reviewDecision": "APPROVED",
            "closingIssuesReferences": { "nodes": [] },
            "timelineItems": { "totalCount": 2, "pageInfo": { "hasPreviousPage": false, "startCursor": "x" }, "nodes": [
                { "__typename": "PullRequestReview", "createdAt": "t1", "state": "APPROVED", "body": "ok", "url": "r", "author": { "login": "bia" } },
                { "__typename": "MergedEvent", "createdAt": "t2", "actor": { "login": "ana" } }
            ] }
        })).unwrap();
        assert_eq!(got["kind"], "pr");
        assert_eq!(got["pr"]["reviewDecision"], "approved");
        assert_eq!(got["pr"]["headOid"], "abc1234def");
        assert_eq!(got["pr"]["threads"][0]["path"], "src/a.rs");
        assert_eq!(got["pr"]["threads"][0]["comments"][0]["actor"], "bia");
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
        let page = super::issues(
            super::Involvement::Involves,
            super::IssueState::Open,
            super::IssueSort::Updated,
            "",
            None,
        )
        .await
        .unwrap();
        println!(
            "issues total={} first={} next={}",
            page["total"], page["items"][0]["title"], page["next"]
        );
        println!(
            "thread={:?}",
            super::review_thread("PRRT_kwDONotARealThread")
                .await
                .err()
                .map(|e| e.to_string())
        );
        let files = super::pull_request_files("rogeriojunior31/Vults", 446, 1)
            .await
            .unwrap();
        println!(
            "files={} next={} first={} omitted={}",
            files["files"].as_array().unwrap().len(),
            files["next"],
            files["files"][0]["path"],
            files["files"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|f| f["patchOmitted"] == true)
                .count()
        );
    }
}

/// The web page of `repository`'s issue `number`, built here from checked parts: a page's own text
/// never chooses where a click goes.
pub fn issue_url(repository: &str, number: u32) -> Option<String> {
    (plain_repo(repository) && !repository.starts_with('-') && number > 0)
        .then(|| format!("https://github.com/{repository}/issues/{number}"))
}

/// Which issues the Issues tab lists: how the person takes part in them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Involvement {
    /// Every issue in the repositories the person owns, whoever opened it.
    Owned,
    Involves,
    Assigned,
    Author,
    Mentions,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IssueState {
    Open,
    Closed,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IssueSort {
    Updated,
    Created,
}

/// The issues the Issues tab shows a page at a time.
const ISSUES_PAGE: u32 = 30;
const MAX_ISSUES_BYTES: usize = 1024 * 1024;

/// GitHub's search query for the tab: the qualifiers the tab's controls set, then the person's own
/// words as GitHub's search box takes them (`repo:` or `label:` work there too). It only searches
/// what the account can read.
pub fn issues_query(
    involvement: Involvement,
    state: IssueState,
    sort: IssueSort,
    words: &str,
) -> Result<String, Error> {
    let words = words.trim();
    if words.chars().count() > 160 || words.chars().any(char::is_control) {
        return Err(Error::Other(
            "Use a search of at most 160 characters, without control characters.".into(),
        ));
    }
    let who = match involvement {
        Involvement::Owned => "user:@me",
        Involvement::Involves => "involves:@me",
        Involvement::Assigned => "assignee:@me",
        Involvement::Author => "author:@me",
        Involvement::Mentions => "mentions:@me",
    };
    let state = match state {
        IssueState::Open => " is:open",
        IssueState::Closed => " is:closed",
        IssueState::All => "",
    };
    let sort = match sort {
        IssueSort::Updated => "sort:updated-desc",
        IssueSort::Created => "sort:created-desc",
    };
    let mut query = format!("is:issue {who}{state} archived:false {sort}");
    if !words.is_empty() {
        query.push(' ');
        query.push_str(words);
    }
    Ok(query)
}

/// One page of the Issues tab, after `after` when given.
pub async fn issues(
    involvement: Involvement,
    state: IssueState,
    sort: IssueSort,
    words: &str,
    after: Option<&str>,
) -> Result<Value, Error> {
    let query = issues_query(involvement, state, sort, words)?;
    if after.is_some_and(|c| c.is_empty() || c.len() > 512 || c.chars().any(char::is_control)) {
        return Err(Error::Other("The GitHub search cursor is invalid.".into()));
    }
    let graph = format!(
        r#"query($q: String!, $after: String) {{
  search(query: $q, type: ISSUE, first: {ISSUES_PAGE}, after: $after) {{
    issueCount pageInfo {{ hasNextPage endCursor }}
    nodes {{ ... on Issue {{
      number title url state createdAt updatedAt
      author {{ login }}
      repository {{ nameWithOwner }}
      labels(first: 10) {{ nodes {{ name color }} }}
      comments {{ totalCount }}
    }} }}
  }}
}}"#
    );
    let mut variables = vec![("q", query.as_str(), false)];
    if let Some(cursor) = after {
        variables.push(("after", cursor, false));
    }
    let (success, stdout, stderr) = graphql(&graph, &variables, MAX_ISSUES_BYTES).await?;
    issues_answer(success, &stdout, &stderr)
}

fn issues_answer(success: bool, stdout: &[u8], stderr: &[u8]) -> Result<Value, Error> {
    if !success {
        return Err(gh_error(false, stderr));
    }
    let data: Value = serde_json::from_slice(stdout).map_err(|_| gh_error(success, stderr))?;
    if data["errors"].as_array().is_some_and(|e| !e.is_empty()) {
        return Err(Error::Partial(
            "GitHub returned part of the search; try again.".into(),
        ));
    }
    let search = &data["data"]["search"];
    let Some(total) = search["issueCount"].as_u64() else {
        return Err(Error::Other("GitHub did not answer the search.".into()));
    };
    let page = &search["pageInfo"];
    let next = (page["hasNextPage"] == true)
        .then(|| page["endCursor"].as_str())
        .flatten()
        .filter(|c| !c.is_empty() && c.len() <= 512);
    let items: Vec<Value> = search["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|n| {
            Some(json!({
                "repository": n["repository"]["nameWithOwner"].as_str()?,
                "number": n["number"].as_u64()?,
                "title": n["title"].as_str()?,
                "url": n["url"].as_str()?,
                "state": n["state"].as_str()?.to_lowercase(),
                "author": login(&n["author"]),
                "createdAt": n["createdAt"],
                "updatedAt": n["updatedAt"],
                "labels": n["labels"]["nodes"].as_array().into_iter().flatten().filter_map(label).collect::<Vec<_>>(),
                "comments": n["comments"]["totalCount"].as_u64().unwrap_or(0),
            }))
        })
        .collect();
    Ok(json!({ "total": total, "items": items, "next": next }))
}

#[cfg(test)]
mod issues_tests {
    use super::*;

    #[test]
    fn a_branch_s_state_names_its_pull_request_and_checks() {
        let repo = json!({ "defaultBranchRef": { "name": "main" }, "ref": { "associatedPullRequests": { "nodes": [{
            "number": 7, "title": "Fix", "url": "https://github.com/o/r/pull/7", "isDraft": true, "baseRefName": "main",
            "commits": { "nodes": [{ "commit": { "statusCheckRollup": { "state": "FAILURE" } } }] } }] } } });
        let a = branch_answer(&repo);
        assert_eq!(a["base"], "main");
        assert_eq!(a["pushed"], true);
        assert_eq!(a["pr"]["number"], 7);
        assert_eq!(a["pr"]["checks"], "failing");
        assert_eq!(a["pr"]["draft"], true);
        let none = branch_answer(&json!({ "defaultBranchRef": { "name": "main" }, "ref": null }));
        assert_eq!(none["pushed"], false);
        assert!(none["pr"].is_null());
        let odd = branch_answer(
            &json!({ "ref": { "associatedPullRequests": { "nodes": [{ "number": 1, "url": "javascript:x" }] } } }),
        );
        assert!(odd["pr"]["url"].is_null(), "only a GitHub link is kept");
        assert!(odd["pr"]["checks"].is_null(), "no checks, no dot");
    }

    #[test]
    fn only_plain_branch_names_are_read() {
        for ok in ["main", "feat/settings-search-usage", "release-1.2", "a_b"] {
            assert!(plain_branch(ok), "{ok}");
        }
        for bad in [
            "",
            "-x",
            "/a",
            "a/",
            "a..b",
            "a b",
            "a;b",
            "a\nb",
            "x.",
            "\u{e9}t\u{e9}",
        ] {
            assert!(!plain_branch(bad), "{bad}");
        }
    }

    #[test]
    fn an_issue_link_is_built_from_checked_parts() {
        assert_eq!(
            issue_url("o/r", 2).as_deref(),
            Some("https://github.com/o/r/issues/2")
        );
        assert_eq!(issue_url("o/r/../x", 2), None);
        assert_eq!(issue_url("-o/r", 2), None);
        assert_eq!(issue_url("o/r", 0), None);
    }

    #[test]
    fn the_query_holds_only_its_own_qualifiers_and_the_words() {
        assert_eq!(
            issues_query(Involvement::Involves, IssueState::Open, IssueSort::Updated, "").unwrap(),
            "is:issue involves:@me is:open archived:false sort:updated-desc"
        );
        assert_eq!(
            issues_query(Involvement::Owned, IssueState::Open, IssueSort::Updated, "").unwrap(),
            "is:issue user:@me is:open archived:false sort:updated-desc"
        );
        assert_eq!(
            issues_query(
                Involvement::Assigned,
                IssueState::All,
                IssueSort::Created,
                "  crash  "
            )
            .unwrap(),
            "is:issue assignee:@me archived:false sort:created-desc crash"
        );
        assert!(
            issues_query(
                Involvement::Author,
                IssueState::Closed,
                IssueSort::Updated,
                "a\nb"
            )
            .is_err()
        );
        assert!(
            issues_query(
                Involvement::Author,
                IssueState::Closed,
                IssueSort::Updated,
                &"x".repeat(161)
            )
            .is_err()
        );
    }

    #[test]
    fn a_page_reads_its_items_and_next_cursor() {
        let body = json!({ "data": { "search": {
            "issueCount": 31, "pageInfo": { "hasNextPage": true, "endCursor": "n1" },
            "nodes": [
                { "number": 2, "title": "Bug", "url": "u", "state": "OPEN", "createdAt": "c", "updatedAt": "u",
                  "author": { "login": "ana" }, "repository": { "nameWithOwner": "o/r" },
                  "labels": { "nodes": [{ "name": "bug", "color": "d73a4a" }] }, "comments": { "totalCount": 4 } },
                {}
            ]
        } } });
        let got = issues_answer(true, body.to_string().as_bytes(), b"").unwrap();
        assert_eq!(got["total"], 31);
        assert_eq!(got["next"], "n1");
        assert_eq!(
            got["items"].as_array().unwrap().len(),
            1,
            "a node GitHub could not fill is skipped"
        );
        assert_eq!(got["items"][0]["state"], "open");
        assert_eq!(got["items"][0]["comments"], 4);
    }
}

/// A repository's labels, for the detail's label picker (C5): the first hundred, by name.
pub async fn repo_labels(repository: &str) -> Result<Value, Error> {
    let (owner, name) = repository
        .split_once('/')
        .filter(|_| plain_repo(repository))
        .ok_or_else(|| Error::Other("Use a GitHub repository in owner/name form.".into()))?;
    let query = r#"query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) { labels(first: 100, orderBy: { field: NAME, direction: ASC }) { nodes { name color } } }
}"#;
    let (success, stdout, stderr) = graphql(
        query,
        &[("owner", owner, false), ("name", name, false)],
        MAX_ISSUES_BYTES,
    )
    .await?;
    if !success {
        return Err(gh_error(false, &stderr));
    }
    let data: Value = serde_json::from_slice(&stdout).map_err(|_| gh_error(success, &stderr))?;
    let nodes = data["data"]["repository"]["labels"]["nodes"]
        .as_array()
        .ok_or_else(|| Error::Other("GitHub did not list the repository's labels.".into()))?;
    Ok(Value::Array(nodes.iter().filter_map(label).collect()))
}

/// A branch name as git allows it, kept to what a ref in a query needs: no `..`, no leading `-` or
/// `/`, no space or control character.
fn plain_branch(b: &str) -> bool {
    !b.is_empty()
        && b.len() <= 200
        && !b.contains("..")
        && !b.starts_with(['-', '/'])
        && !b.ends_with(['/', '.'])
        && b.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/'))
}

/// The chat's workspace bar (W4, W5): the repository's default branch, whether `branch` is on
/// GitHub, and its open pull request with the head commit's checks.
pub async fn branch_state(repository: &str, branch: &str) -> Result<Value, Error> {
    let (owner, name) = repository
        .split_once('/')
        .filter(|_| plain_repo(repository))
        .ok_or_else(|| Error::Other("Use a GitHub repository in owner/name form.".into()))?;
    if !plain_branch(branch) {
        return Err(Error::Other("That branch name cannot be read.".into()));
    }
    let query = r#"query($owner: String!, $name: String!, $ref: String!) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { name }
    ref(qualifiedName: $ref) {
      associatedPullRequests(first: 1, states: OPEN, orderBy: { field: UPDATED_AT, direction: DESC }) {
        nodes { number title url isDraft baseRefName commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } }
      }
    }
  }
}"#;
    let qualified = format!("refs/heads/{branch}");
    let (success, stdout, stderr) = graphql(
        query,
        &[
            ("owner", owner, false),
            ("name", name, false),
            ("ref", &qualified, false),
        ],
        MAX_ISSUES_BYTES,
    )
    .await?;
    if !success {
        return Err(gh_error(false, &stderr));
    }
    let data: Value = serde_json::from_slice(&stdout).map_err(|_| gh_error(success, &stderr))?;
    let repo = &data["data"]["repository"];
    if repo.is_null() {
        return Err(Error::Other("GitHub did not find that repository.".into()));
    }
    Ok(branch_answer(repo))
}

fn branch_answer(repo: &Value) -> Value {
    let pr = &repo["ref"]["associatedPullRequests"]["nodes"][0];
    let checks = pr["commits"]["nodes"][0]["commit"]["statusCheckRollup"]["state"]
        .as_str()
        .map(|s| match s {
            "SUCCESS" => "passing",
            "FAILURE" | "ERROR" => "failing",
            _ => "pending",
        });
    json!({
        "base": repo["defaultBranchRef"]["name"].as_str(),
        "pushed": !repo["ref"].is_null(),
        "pr": pr["number"].as_u64().map(|n| json!({
            "number": n,
            "title": bounded_text(pr["title"].as_str().unwrap_or(""), 300).0,
            "url": pr["url"].as_str().filter(|u| u.starts_with("https://github.com/")),
            "draft": pr["isDraft"].as_bool().unwrap_or(false),
            "base": pr["baseRefName"].as_str(),
            "checks": checks,
        })),
    })
}

/// Files a pull request's Code tab reads at once; GitHub pages them by a hundred.
const FILES_PAGE: u32 = 100;
const MAX_FILES_BYTES: usize = 4 * 1024 * 1024;
/// One file's patch past this is left out: the tab offers it on GitHub instead.
const MAX_PATCH: usize = 200 * 1024;

/// A page of a pull request's changed files, each with its own patch (C8).
pub async fn pull_request_files(repository: &str, number: u32, page: u32) -> Result<Value, Error> {
    let (owner, name) = repository
        .split_once('/')
        .filter(|_| plain_repo(repository))
        .ok_or_else(|| Error::Other("Use a GitHub repository in owner/name form.".into()))?;
    if number == 0 || number > i32::MAX as u32 || !(1..=30).contains(&page) {
        return Err(Error::Other("That pull request or page is out of range.".into()));
    }
    let path = format!("repos/{owner}/{name}/pulls/{number}/files?per_page={FILES_PAGE}&page={page}");
    let value = super::gh_api_json(&path, MAX_FILES_BYTES).await?;
    files_answer(&value, page)
}

fn files_answer(value: &Value, page: u32) -> Result<Value, Error> {
    let items = value
        .as_array()
        .ok_or_else(|| Error::Partial("GitHub did not list the pull request's files.".into()))?;
    let files: Vec<Value> = items
        .iter()
        .filter_map(|f| {
            let patch = f["patch"].as_str().filter(|p| p.len() <= MAX_PATCH);
            Some(json!({
                "path": f["filename"].as_str()?,
                "previous": f["previous_filename"],
                "status": f["status"].as_str()?,
                "additions": f["additions"].as_u64().unwrap_or(0),
                "deletions": f["deletions"].as_u64().unwrap_or(0),
                "patch": patch,
                // GitHub leaves the patch out of a binary or very large file; so does this.
                "patchOmitted": patch.is_none(),
            }))
        })
        .collect();
    let next = (items.len() as u32 == FILES_PAGE && page < 30).then_some(page + 1);
    Ok(json!({ "files": files, "next": next }))
}

#[cfg(test)]
mod files_tests {
    use super::*;

    #[test]
    fn a_page_of_files_keeps_each_patch_or_says_it_is_left_out() {
        let page = json!([
            { "filename": "src/a.rs", "status": "modified", "additions": 2, "deletions": 1, "patch": "@@ -1,2 +1,3 @@\n a\n-b\n+c\n+d" },
            { "filename": "logo.png", "status": "added", "additions": 0, "deletions": 0 },
            { "filename": "big.txt", "status": "added", "additions": 1, "deletions": 0, "patch": "x".repeat(MAX_PATCH + 1) },
            { "status": "added" }
        ]);
        let got = files_answer(&page, 1).unwrap();
        let files = got["files"].as_array().unwrap();
        assert_eq!(files.len(), 3, "a file without a name is skipped");
        assert_eq!(files[0]["patchOmitted"], false);
        assert_eq!(files[1]["patchOmitted"], true, "binary");
        assert_eq!(files[2]["patchOmitted"], true, "too large");
        assert_eq!(got["next"], Value::Null);
        assert!(files_answer(&json!({}), 1).is_err());
    }
}

/// A review thread's id as GitHub gives it: short, no spaces or controls, never a flag.
fn thread_id(id: &str) -> Result<&str, Error> {
    (!id.is_empty()
        && id.len() <= 128
        && !id.starts_with('-')
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '=')))
    .then_some(id)
    .ok_or_else(|| Error::Other("That review thread id is not GitHub's.".into()))
}

/// One review thread's state for resolving it: who would act, where it is, whether it is settled,
/// and whether that account may change it. Read before the preview and again before the write.
pub async fn review_thread(id: &str) -> Result<Value, Error> {
    let id = thread_id(id)?;
    let query = r#"query($id: ID!) {
  viewer { login }
  node(id: $id) { ... on PullRequestReviewThread {
    id isResolved viewerCanResolve viewerCanUnresolve path line
    pullRequest { number repository { nameWithOwner } }
  } }
}"#;
    let (success, stdout, stderr) = graphql(query, &[("id", id, false)], MAX_ISSUES_BYTES).await?;
    thread_answer(success, &stdout, &stderr)
}

fn thread_answer(success: bool, stdout: &[u8], stderr: &[u8]) -> Result<Value, Error> {
    if !success {
        return Err(gh_error(false, stderr));
    }
    let data: Value = serde_json::from_slice(stdout).map_err(|_| gh_error(success, stderr))?;
    let node = &data["data"]["node"];
    let (Some(id), Some(resolved), Some(login), Some(repository), Some(number)) = (
        node["id"].as_str(),
        node["isResolved"].as_bool(),
        data["data"]["viewer"]["login"].as_str(),
        node["pullRequest"]["repository"]["nameWithOwner"].as_str(),
        node["pullRequest"]["number"].as_u64(),
    ) else {
        return Err(Error::Other(
            "GitHub could not find that review thread, or your account cannot read it.".into(),
        ));
    };
    Ok(json!({
        "id": id, "resolved": resolved, "login": login, "repository": repository, "number": number,
        "path": node["path"], "line": node["line"],
        "canResolve": node["viewerCanResolve"] == true, "canUnresolve": node["viewerCanUnresolve"] == true,
    }))
}

/// Resolves or unresolves a review thread. Only after a fresh `review_thread` read agreed.
pub async fn set_thread_resolved(id: &str, resolve: bool) -> Result<(), Error> {
    let id = thread_id(id)?;
    let mutation = if resolve {
        "mutation($id: ID!) { resolveReviewThread(input: { threadId: $id }) { thread { id isResolved } } }"
    } else {
        "mutation($id: ID!) { unresolveReviewThread(input: { threadId: $id }) { thread { id isResolved } } }"
    };
    let (success, stdout, stderr) = graphql(mutation, &[("id", id, false)], MAX_ISSUES_BYTES).await?;
    if !success {
        return Err(gh_error(false, &stderr));
    }
    let data: Value = serde_json::from_slice(&stdout).map_err(|_| gh_error(success, &stderr))?;
    if data["errors"].as_array().is_some_and(|e| !e.is_empty()) {
        return Err(Error::Other("GitHub did not change the thread.".into()));
    }
    Ok(())
}

#[cfg(test)]
mod thread_tests {
    use super::*;

    #[test]
    fn a_thread_id_is_checked_before_any_request() {
        assert!(thread_id("PRRT_kwDOAbc123-_=").is_ok());
        for bad in ["", "-flag", "a b", "a\nb", &"x".repeat(129)] {
            assert!(thread_id(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn a_thread_reads_who_acts_and_what_they_may_do() {
        let body = json!({ "data": { "viewer": { "login": "me" }, "node": {
            "id": "PRRT_1", "isResolved": false, "viewerCanResolve": true, "viewerCanUnresolve": false, "path": "src/a.rs", "line": 4,
            "pullRequest": { "number": 7, "repository": { "nameWithOwner": "o/r" } } } } });
        let got = thread_answer(true, body.to_string().as_bytes(), b"").unwrap();
        assert_eq!(got["login"], "me");
        assert_eq!(got["canResolve"], true);
        assert_eq!(got["number"], 7);
        let missing = json!({ "data": { "viewer": { "login": "me" }, "node": null } });
        assert!(thread_answer(true, missing.to_string().as_bytes(), b"").is_err());
    }
}

/// The Actions runs that failed on a pull request's head commit, for *Rerun failed checks* (C11):
/// each run's id, latest attempt and workflow name. A run still going, or one that passed, is left.
pub async fn failed_runs(repository: &str, head_sha: &str) -> Result<Value, Error> {
    let (owner, name) = repository
        .split_once('/')
        .filter(|_| plain_repo(repository))
        .ok_or_else(|| Error::Other("Use a GitHub repository in owner/name form.".into()))?;
    if !(7..=64).contains(&head_sha.len()) || !head_sha.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(Error::Other("That is not a commit.".into()));
    }
    let path = format!("repos/{owner}/{name}/actions/runs?head_sha={head_sha}&per_page=30");
    let value = super::gh_api_json(&path, MAX_ISSUES_BYTES).await?;
    runs_answer(&value)
}

fn runs_answer(value: &Value) -> Result<Value, Error> {
    let runs = value["workflow_runs"]
        .as_array()
        .ok_or_else(|| Error::Partial("GitHub did not list the commit's Actions runs.".into()))?;
    Ok(Value::Array(
        runs.iter()
            .filter(|r| r["status"] == "completed" && matches!(r["conclusion"].as_str(), Some("failure" | "timed_out")))
            .filter_map(|r| {
                Some(json!({ "id": r["id"].as_u64()?, "attempt": r["run_attempt"].as_u64()?, "name": r["name"].as_str()? }))
            })
            .collect(),
    ))
}

#[cfg(test)]
mod runs_tests {
    use super::*;

    #[test]
    fn only_finished_failed_runs_are_offered_again() {
        let got = runs_answer(&json!({ "workflow_runs": [
            { "id": 1, "run_attempt": 2, "name": "ci", "status": "completed", "conclusion": "failure" },
            { "id": 2, "run_attempt": 1, "name": "lint", "status": "completed", "conclusion": "success" },
            { "id": 3, "run_attempt": 1, "name": "slow", "status": "in_progress", "conclusion": null },
            { "id": 4, "run_attempt": 1, "name": "e2e", "status": "completed", "conclusion": "timed_out" }
        ] }))
        .unwrap();
        assert_eq!(
            got,
            json!([{ "id": 1, "attempt": 2, "name": "ci" }, { "id": 4, "attempt": 1, "name": "e2e" }])
        );
        assert!(runs_answer(&json!({})).is_err());
    }
}
