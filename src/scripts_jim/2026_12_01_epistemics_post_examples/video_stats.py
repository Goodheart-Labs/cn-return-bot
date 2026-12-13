# /// script
# dependencies = ["requests", "python-dotenv"]
# ///
"""Prints the channel, title, upload day and view count of YouTube videos.

    uv run src/scripts_jim/2026_12_01_epistemics_post_examples/video_stats.py <video id>...

It asks the YouTube Data API, which answers from the devbox. One call covers up
to 50 videos and costs 1 of the 10,000 free quota units a day.
"""

import os
import sys

import requests
from dotenv import load_dotenv

load_dotenv()
MAX_IDS_PER_CALL = 50
REQUEST_TIMEOUT_SECONDS = 30

video_ids = sys.argv[1:]
for first in range(0, len(video_ids), MAX_IDS_PER_CALL):
    response = requests.get(
        "https://www.googleapis.com/youtube/v3/videos",
        params={
            "part": "snippet,statistics",
            "id": ",".join(video_ids[first : first + MAX_IDS_PER_CALL]),
            "key": os.environ["YOUTUBE_DATA_V3_API_KEY"],
        },
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    for video in response.json()["items"]:
        snippet = video["snippet"]
        views = int(video["statistics"].get("viewCount", 0))
        print(f"{video['id']}  {snippet['publishedAt'][:10]}  {views:>12,} views  {snippet['channelTitle']}: {snippet['title']}")
