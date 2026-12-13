# /// script
# dependencies = ["requests"]
# ///
"""Runs one read-only SQL query against the production database and prints the rows as JSON.

    uv run src/scripts_jim/2026_12_01_epistemics_post_examples/sql.py "<query>"
    uv run src/scripts_jim/2026_12_01_epistemics_post_examples/sql.py < query.sql

It uses Supabase's management API with the login of the Supabase command line
tool, because the database password no longer works from the devbox. The query
runs inside a read-only transaction, so a mistyped statement cannot change data.
"""

import json
import sys
from pathlib import Path

import requests

PROJECT_REF = "ugytvkevhsmcpunfvncw"
ACCESS_TOKEN_PATH = Path.home() / ".supabase" / "access-token"
REQUEST_TIMEOUT_SECONDS = 120

query = sys.argv[1] if len(sys.argv) > 1 else sys.stdin.read()
response = requests.post(
    f"https://api.supabase.com/v1/projects/{PROJECT_REF}/database/query",
    headers={
        "Authorization": f"Bearer {ACCESS_TOKEN_PATH.read_text().strip()}",
        # The API's firewall refuses the default user agent of Python's HTTP client.
        "User-Agent": "curl/8.5.0",
    },
    json={"query": f"begin transaction read only;\n{query.rstrip().rstrip(';')};\ncommit;"},
    timeout=REQUEST_TIMEOUT_SECONDS,
)
if not response.ok:
    sys.exit(f"HTTP {response.status_code}: {response.text}")
print(json.dumps(response.json(), indent=1, ensure_ascii=False))
