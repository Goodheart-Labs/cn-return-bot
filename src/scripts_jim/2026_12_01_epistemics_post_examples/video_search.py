# /// script
# dependencies = ["requests", "python-dotenv"]
# ///
"""Lists the most viewed YouTube videos for a search query, with their view counts.

    uv run src/scripts_jim/2026_12_01_epistemics_post_examples/video_search.py "<query>" [published after, as yyyy-mm-dd]

It asks the YouTube Data API. One search costs 100 of the 10,000 free quota
units a day, so use it for a handful of queries, not for hundreds.
"""

import os
import sys

import requests
from dotenv import load_dotenv

load_dotenv()
API = "https://www.googleapis.com/youtube/v3"
KEY = os.environ["YOUTUBE_DATA_V3_API_KEY"]
RESULTS_PER_QUERY = 25
REQUEST_TIMEOUT_SECONDS = 30

query = sys.argv[1]
search_params = {"part": "id", "type": "video", "q": query, "order": "viewCount", "maxResults": RESULTS_PER_QUERY, "key": KEY}
if len(sys.argv) > 2:
    search_params["publishedAfter"] = f"{sys.argv[2]}T00:00:00Z"
search = requests.get(f"{API}/search", params=search_params, timeout=REQUEST_TIMEOUT_SECONDS)
search.raise_for_status()
video_ids = [item["id"]["videoId"] for item in search.json()["items"]]

videos = requests.get(
    f"{API}/videos",
    params={"part": "snippet,statistics", "id": ",".join(video_ids), "key": KEY},
    timeout=REQUEST_TIMEOUT_SECONDS,
)
videos.raise_for_status()
by_views = sorted(videos.json()["items"], key=lambda video: -int(video["statistics"].get("viewCount", 0)))
for video in by_views:
    snippet = video["snippet"]
    views = int(video["statistics"].get("viewCount", 0))
    print(f"{video['id']}  {snippet['publishedAt'][:10]}  {views:>12,} views  {snippet['channelTitle']}: {snippet['title']}")
