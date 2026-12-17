"""Upload the live app to a Hugging Face Space (Docker SDK).

Used by .github/workflows/huggingface.yml.  Environment:
  HF_TOKEN        Hugging Face access token with write permission (required)
  HF_SPACE        "<user>/<space-name>"; default "<token owner>/meridian-markets"
  SEC_USER_AGENT  optional; stored as a Space secret so SEC requests use your contact
The Space is created on the first run if it does not exist.
"""
from __future__ import annotations

import os
import shutil
import sys
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parent.parent
FILES = ["server.py", "data.py", "markets_ext.py", "company.py", "requirements.txt", "Dockerfile", ".dockerignore"]
DIRS = ["static", "seed"]

SPACE_README = """---
title: Meridian Markets
emoji: 📈
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
short_description: 美股研究儀表板（大盤、技術分析、總經、個股估值）
---

# Meridian Markets — 美股研究儀表板

即時版：任何美股代號都能查。資料來源 Yahoo、SEC EDGAR、FRED、美國財政部。
閒置一段時間後會休眠，再次開啟需要 1～2 分鐘喚醒並下載資料。

程式碼與每小時更新的靜態版：https://github.com/lee851104/shepherd

僅供學習研究，不構成投資建議。
"""


def main() -> int:
    token = os.environ.get("HF_TOKEN")
    if not token:
        print("HF_TOKEN not set — skipping Hugging Face deployment.")
        return 0
    api = HfApi(token=token)
    space = os.environ.get("HF_SPACE") or f"{api.whoami()['name']}/meridian-markets"
    api.create_repo(space, repo_type="space", space_sdk="docker", exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        for f in FILES:
            shutil.copy2(ROOT / f, stage / f)
        for d in DIRS:
            shutil.copytree(ROOT / d, stage / d)
        (stage / "README.md").write_text(SPACE_README, encoding="utf-8")
        api.upload_folder(repo_id=space, repo_type="space", folder_path=stage,
                          commit_message=f"Sync from GitHub {os.environ.get('GITHUB_SHA', '')[:7]}".strip(),
                          delete_patterns=["*"])   # mirror: remove files that no longer exist

    ua = os.environ.get("SEC_USER_AGENT")
    if ua:
        api.add_space_secret(space, "SEC_USER_AGENT", ua)
    print(f"Deployed to https://huggingface.co/spaces/{space}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
