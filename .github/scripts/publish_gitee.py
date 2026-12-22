#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把源码与 APK 镜像发布到 Gitee：推送源码建立 commit，创建/复用 Release，上传 APK 附件。
令牌只从环境变量 GITEE_TOKEN 读取，不写入任何文件、不打印。"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

API = "https://gitee.com/api/v5/"
OWNER = "luxianhu_admin"
REPO = "ledger-app"
GIT_REMOTE = "https://gitee.com/%s/%s.git" % (OWNER, REPO)
TOKEN = os.environ.get("GITEE_TOKEN", "")
VERSION = os.environ.get("VERSION", "")
TAG = "v" + VERSION
APK_PATH = "ledger.apk"
NOTES_PATH = "RELEASE_NOTES.md"


def fail(msg):
    print("[gitee] ERROR:", msg)
    sys.exit(1)


def api_request(method, path, params=None, payload=None, allow_404=False):
    """JSON 接口。参数走 query（Gitee v5 惯例），返回 dict。"""
    params = dict(params or {})
    params["access_token"] = TOKEN
    url = API + path + "?" + urllib.parse.urlencode(params)
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            body = resp.read().decode("utf-8", "replace")
            return json.loads(body) if body.strip() else {}
    except urllib.error.HTTPError as e:
        if allow_404 and e.code == 404:
            return None
        fail("API %s %s -> %s: %s" % (method, path, e.code, e.read().decode("utf-8", "replace")[:300]))


def current_branch():
    return subprocess.check_output(
        ["git", "rev-parse", "--abbrev-ref", "HEAD"], text=True
    ).strip()


def push_source(branch):
    """一次性 URL 推送源码，token 不写入 .git/config。"""
    if not TOKEN:
        fail("GITEE_TOKEN 未设置")
    auth_remote = "https://oauth2:%s@gitee.com/%s/%s.git" % (TOKEN, OWNER, REPO)
    cmd = ["git", "push", "-f", auth_remote, "HEAD:refs/heads/" + branch]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if res.returncode != 0:
        fail("推送源码失败: " + (res.stderr or res.stdout)[-500:])
    print("[gitee] 源码已推送到分支", branch)


def ensure_release(branch):
    """按 tag 查 release；不存在则创建（带中文说明）。返回 release id。"""
    path = "repos/%s/%s/releases/tags/%s" % (OWNER, REPO, urllib.parse.quote(TAG))
    existing = api_request("GET", path, allow_404=True)
    if isinstance(existing, dict) and existing.get("id"):
        print("[gitee] 复用已有 Release", TAG)
        return existing["id"]
    notes = ""
    if os.path.exists(NOTES_PATH):
        with open(NOTES_PATH, "r", encoding="utf-8") as f:
            notes = f.read().strip()
    payload = {
        "tag_name": TAG,
        "name": "简易记账 " + TAG,
        "body": notes,
        "target_commitish": branch,
        "prerelease": False,
    }
    created = api_request("POST", "repos/%s/%s/releases" % (OWNER, REPO), payload=payload)
    if not isinstance(created, dict) or not created.get("id"):
        fail("创建 Release 失败: " + str(created)[:300])
    print("[gitee] 已创建 Release", TAG)
    return created["id"]


def upload_apk(release_id):
    """multipart 上传 APK 附件，字段 access_token + file。同名附件已存在则跳过。"""
    fname = os.path.basename(APK_PATH)
    existing = api_request("GET", "repos/%s/%s/releases/%s/attach_files" % (OWNER, REPO, release_id))
    if isinstance(existing, list) and any(x.get("name") == fname for x in existing):
        print("[gitee] APK 附件已存在，跳过上传:", fname)
        return
    path = "repos/%s/%s/releases/%s/attach_files" % (OWNER, REPO, release_id)
    boundary = "----wb" + uuid.uuid4().hex
    with open(APK_PATH, "rb") as f:
        apk_bytes = f.read()
    body = b""
    body += ("--%s\r\n" % boundary).encode()
    body += ('Content-Disposition: form-data; name="access_token"\r\n\r\n').encode()
    body += (TOKEN + "\r\n").encode()
    body += ("--%s\r\n" % boundary).encode()
    body += (
        'Content-Disposition: form-data; name="file"; filename="%s"\r\n' % fname
    ).encode()
    body += b"Content-Type: application/vnd.android.package-archive\r\n\r\n"
    body += apk_bytes
    body += ("\r\n--%s--\r\n" % boundary).encode()
    url = API + path
    req = urllib.request.Request(url, data=body, method="POST")
    req.add_header("Content-Type", "multipart/form-data; boundary=%s" % boundary)
    req.add_header("Accept", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:
            result = json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        fail("上传附件失败: %s: %s" % (e.code, e.read().decode("utf-8", "replace")[:300]))
    if isinstance(result, dict) and result.get("id"):
        print("[gitee] APK 附件已上传:", fname)
    else:
        fail("上传附件返回异常: " + str(result)[:300])


def main():
    if not TOKEN or not VERSION:
        fail("缺少环境变量 GITEE_TOKEN 或 VERSION")
    if not os.path.exists(APK_PATH):
        fail("找不到 " + APK_PATH)
    branch = current_branch()
    push_source(branch)
    release_id = ensure_release(branch)
    upload_apk(release_id)
    print("[gitee] 完成：https://gitee.com/%s/%s/releases/tag/%s" % (OWNER, REPO, TAG))


if __name__ == "__main__":
    main()
