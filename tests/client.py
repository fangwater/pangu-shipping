"""Run by TestHTTPSClient in a temporary directory with an ephemeral key."""
import contextlib
import hashlib
import io
import json
import pathlib
import sys

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

import snapshots

assert sys.argv[1].startswith("https://127.0.0.1:")
snapshots.BASE = sys.argv[1] + "/api/v1"
key = Ed25519PrivateKey.from_private_bytes(sys.stdin.buffer.read(32))
pathlib.Path("test.key").write_bytes(key.private_bytes(
    serialization.Encoding.PEM, serialization.PrivateFormat.OpenSSH, serialization.NoEncryption()
))


def run(*args):
    sys.argv = ["snapshots.py", *args, "--key", "test.key"]
    with contextlib.redirect_stdout(io.StringIO()) as out:
        snapshots.main()
    return json.loads(out.getvalue())


body = pathlib.Path("fixture.json").read_bytes()
for name, data in [("data.js", body), ("invalid.json", b"window.HEADWAY = " + body + b";"),
                   ("invalid.json", b'{"today":"2026-01-01","x":NaN}')]:
    pathlib.Path(name).write_bytes(data)
    try:
        snapshots.read_snapshot(pathlib.Path(name))
    except (SystemExit, ValueError):
        continue
    raise AssertionError("unexpected client input accepted")

assert run("validate", "fixture.json")["status"] == "validated"
assert run("status")["status"] == "empty"
receipt = run("put", "fixture.json")
assert receipt["sha256"] == hashlib.sha256(body).hexdigest()
assert run("status", "--date", receipt["date"])["id"] == receipt["id"]
assert run("put", "fixture.json")["status"] == "unchanged"
pdf = pathlib.Path("TEST-发票.pdf")
pdf.write_bytes(b"%PDF-1.4\n%%EOF")
args = ("upload", pdf.name, "--snapshot-id", str(receipt["id"]), "--bl", "TEST", "--label", "发票")
file = run(*args)
assert file["name"] == pdf.name and file["label"] == "发票"
assert file["sha256"] == hashlib.sha256(pdf.read_bytes()).hexdigest()
assert run(*args)["status"] == "unchanged"
assert run("file", "--id", str(file["id"])) == file
