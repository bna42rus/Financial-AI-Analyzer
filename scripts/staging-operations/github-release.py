"""Nonprivileged fetcher for a verified Finance Staging GitHub artifact."""
import base64
import hashlib
import json
import re
import sys
import urllib.parse
import urllib.error
import urllib.request

REPO = "bna42rus/Financial-AI-Analyzer"
BRANCH = "feature/analyzer-r11-independent-composition-20261205"
WORKFLOWS = ("analyzer-r11-offline.yml", "analyzer-r11-full-regression.yml")
MAX = 120_000_000


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


opener = urllib.request.build_opener(NoRedirect())


def api(endpoint, token):
    return opener.open(urllib.request.Request(
        "https://api.github.com/repos/" + REPO + "/" + endpoint,
        headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28"},
    ), timeout=25)


def metadata(endpoint, token):
    with api(endpoint, token) as reply:
        raw = reply.read(4_000_001)
    if len(raw) > 4_000_000:
        raise ValueError("GITHUB_METADATA_TOO_LARGE")
    return json.loads(raw)


def prove_workflows(sha, token, workflows):
    result = {}
    for workflow in WORKFLOWS:
        query = urllib.parse.urlencode({"branch": BRANCH, "head_sha": sha, "event": "push", "per_page": 10})
        runs = metadata("actions/workflows/" + workflow + "/runs?" + query, token)["workflow_runs"]
        run = next((item for item in runs if item["head_sha"] == sha and item["head_branch"] == BRANCH
                    and item["head_repository"]["full_name"] == REPO
                    and item["path"] == ".github/workflows/" + workflow and item["event"] == "push"), None)
        if not run or run["status"] != "completed" or run["conclusion"] != "success" or run["run_attempt"] != 1:
            raise ValueError("GITHUB_REQUIRED_CI_UNVERIFIED")
        source = metadata("contents/.github/workflows/" + workflow + "?ref=" + sha, token)
        if source["encoding"] != "base64" or hashlib.sha256(
            base64.b64decode(source["content"])
        ).hexdigest() != workflows[workflow]:
            raise ValueError("GITHUB_WORKFLOW_CHANGED")
        result[workflow] = run["id"]
    pack = metadata("contents/scripts/staging-operations/pack.py?ref=" + sha, token)
    if pack["encoding"] != "base64" or hashlib.sha256(
        base64.b64decode(pack["content"])
    ).hexdigest() != workflows["pack.py"]:
        raise ValueError("GITHUB_PACKER_CHANGED")
    compare = metadata("compare/" + sha + "..." + urllib.parse.quote(BRANCH, safe="") + "?per_page=1", token)
    if compare["status"] not in ("ahead", "identical") or compare["merge_base_commit"]["sha"] != sha:
        raise ValueError("GITHUB_BRANCH_MEMBERSHIP_UNVERIFIED")
    return result


def artifact(sha, token, run):
    data = metadata(f"actions/runs/{run}/artifacts?per_page=100", token)
    selected = [item for item in data["artifacts"] if item["name"] == "cashneuro-staging-compatible-" + sha and not item["expired"]]
    if len(selected) != 1:
        raise ValueError("GITHUB_RELEASE_ARTIFACT_UNAVAILABLE")
    item = selected[0]
    digest, size = item.get("digest"), item["size_in_bytes"]
    if not isinstance(digest, str) or not re.fullmatch(r"sha256:[a-f0-9]{64}", digest) or not 1 <= size <= MAX:
        raise ValueError("GITHUB_ARTIFACT_DIGEST_INVALID")
    if item["workflow_run"]["id"] != run or item["workflow_run"]["head_sha"] != sha:
        raise ValueError("GITHUB_ARTIFACT_RUN_MISMATCH")
    return item["id"], digest[7:], size


def download(artifact_id, token, digest, size, output):
    try:
        with api(f"actions/artifacts/{artifact_id}/zip", token):
            raise ValueError("GITHUB_ARTIFACT_REDIRECT_REQUIRED")
    except urllib.error.HTTPError as error:
        if error.code not in (302, 307):
            raise
        url = error.headers.get("Location", "")
        error.close()
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme != "https" or parsed.username or parsed.password or parsed.port or parsed.fragment
            or not re.fullmatch(r"(?:productionresultssa\d+\.blob\.core\.windows\.net|"
                                r"actions-results-[a-z0-9-]+\.blob\.core\.windows\.net|objects\.githubusercontent\.com)",
                                parsed.hostname or "")):
        raise ValueError("GITHUB_ARTIFACT_ORIGIN_DENIED")
    total = 0
    hashed = hashlib.sha256()
    # Do not forward the GitHub token to the storage origin.
    with opener.open(url, timeout=30) as reply:
        while chunk := reply.read(262144):
            total += len(chunk)
            if total > size:
                raise ValueError("GITHUB_ARTIFACT_SIZE_MISMATCH")
            hashed.update(chunk)
            output.write(chunk)
    if total != size or hashed.hexdigest() != digest:
        raise ValueError("GITHUB_ARTIFACT_DIGEST_MISMATCH")


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"[a-f0-9]{40}", sys.argv[1]):
        raise ValueError("GITHUB_RELEASE_SHA_INVALID")
    data = json.loads(sys.stdin.buffer.read(8192))
    sha = sys.argv[1]
    result = prove_workflows(sha, data["token"], data["workflows"])
    artifact_id, digest, size = artifact(sha, data["token"], result[WORKFLOWS[1]])
    output = sys.stdout.buffer
    output.write(json.dumps({"ci": result, "digest": digest, "size": size}).encode() + b"\n")
    download(artifact_id, data["token"], digest, size, output)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        code = str(error) if type(error) is ValueError else ""
        print(code if re.fullmatch(r"GITHUB_[A-Z_]{1,60}", code) else "GITHUB_RELEASE_FETCH_FAILED", file=sys.stderr)
        sys.exit(1)
