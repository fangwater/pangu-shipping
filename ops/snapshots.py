#!/usr/bin/env python3
"""HTTPS client for the shipping snapshot API. The private key stays on this machine."""
import argparse
import base64
import datetime
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import load_ssh_private_key

BASE = "https://198.84.104.201/shipping/api/v1/snapshots"


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def token(key):
    now = int(time.time())
    header = {"alg": "EdDSA", "typ": "JWT"}
    payload = {"iss": "workbuddy", "aud": "pangu-shipping:snapshots", "iat": now, "exp": now + 120}
    message = ".".join(b64(json.dumps(obj).encode()) for obj in (header, payload))
    return message + "." + b64(key.sign(message.encode("ascii")))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def call(key, method, path, body=None, version=None):
    headers = {"Authorization": "Bearer " + token(key), "Content-Type": "application/json"}
    if version is not None:
        headers["If-Match"] = f'"{version}"'
    request = urllib.request.Request(BASE + "/" + path, data=body, headers=headers, method=method)
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=180) as response:
            result = json.load(response)
    except urllib.error.HTTPError as exc:
        error = json.load(exc)["error"] if exc.headers.get_content_type() == "application/json" else exc.reason
        raise SystemExit(f"HTTP {exc.code} {error}") from None
    print(json.dumps(result, ensure_ascii=False))
    return result


def read_snapshot(path):
    if path.stat().st_size > 50 * 1024 * 1024:
        raise SystemExit("文件超过 50 MB")
    text = path.read_text(encoding="utf-8-sig").strip()
    text = re.sub(r"^(?:(?://[^\n]*\n|/\*.*?\*/)\s*)*", "", text, flags=re.S)
    text = re.sub(r"^window\s*\.\s*HEADWAY\s*=\s*", "", text).rstrip(";").strip()
    doc = json.loads(text)
    if not isinstance(doc, dict):
        raise SystemExit("文件必须包含 HEADWAY JSON 对象")
    date = doc["today"]
    if datetime.date.fromisoformat(date).isoformat() != date:
        raise SystemExit("today 格式应为 YYYY-MM-DD")
    return date, text.encode()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["status", "validate", "put"])
    parser.add_argument("file", nargs="?", type=pathlib.Path)
    parser.add_argument("--date", default="current")
    parser.add_argument("--if-match", type=int, help="同日修订的当前截面 id")
    parser.add_argument("--key", default=os.getenv("PANGU_SHIPPING_KEY", "~/.ssh/pangu-purchase-deploy"))
    args = parser.parse_args()
    key = load_ssh_private_key(pathlib.Path(args.key).expanduser().read_bytes(), password=None)
    if not isinstance(key, Ed25519PrivateKey):
        parser.error("需要已登记的 Ed25519 私钥")
    if args.action == "status":
        if args.date != "current":
            args.date = datetime.date.fromisoformat(args.date).isoformat()
        call(key, "GET", args.date)
        return
    if not args.file:
        parser.error("缺少 data.js 或 JSON 文件")
    date, body = read_snapshot(args.file)
    if args.action == "validate":
        call(key, "POST", "validate", body)
    else:
        call(key, "PUT", date, body, args.if_match)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as exc:
        sys.exit(str(exc))
