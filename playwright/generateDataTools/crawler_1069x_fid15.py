#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
1069x 專用爬蟲（與 tt1069 分離）
目標：
- https://bbs.1069x.ru/forum.php?mod=forumdisplay&fid=15
- 解析主題頁並擷取圖片/影片連結
- 輸出 JSON chunks/manifest（timestamp + merged）

環境變數（可選）
- X1069_ACCOUNT / X1069_PASSWORD：登入帳密
- BBS_ACCOUNT / BBS_PASSWORD：登入帳密（相容既有 .env）
- X1069_COOKIE：直接帶入 Cookie（格式: key=value; key2=value2）
"""

from __future__ import annotations

import os
import re
import sys
import time
import json
import argparse
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple
from urllib.parse import parse_qs, urljoin, urlparse

import requests
from bs4 import BeautifulSoup
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

BASE_URL = "https://bbs.1069x.ru"
TARGET_FORUM_FIDS = [15]
TIMEOUT = 20
PAGE_DELAY = 1.2
THREAD_DELAY = 0.7
# 先只跑第一頁，便於快速驗證 merged
MAX_PAGES: Optional[int] = None
MAX_THREADS: Optional[int] = None

INDEX_DATA_DIR = "index_data"
INDEX_CHUNK_SIZE = 120

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_DIR = SCRIPT_DIR.parent
CAPTCHA_IMAGE_PATH = SCRIPT_DIR / "captcha_1069x.png"

VIDEO_HINT_KEYWORDS = [
    ".mp4", ".m3u8", ".mov", ".avi", ".wmv", ".flv", ".mkv", ".webm",
    "stream", "video", "playvid", "youtube.com", "youtu.be", "vimeo.com",
]

IMAGE_HINT_KEYWORDS = [
    ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg",
    "image", "img", "photo", "pic",
]

IMAGE_NOISE_HINTS = [
    "/uc_server/avatar.php",
    "/static/image/common/",
    "/static/image/smiley/",
    "/static/image/editor/",
    "/template/",
    "avatar",
    "smiley",
]


def load_env_file() -> None:
    env_paths = [
        Path(".") / ".env",
        SCRIPT_DIR / ".env",
        SCRIPT_DIR.parent / ".env",
        SCRIPT_DIR.parent.parent / ".env",
        Path("d:\\maple\\AI\\skillTest\\.env"),
    ]

    for env_path in env_paths:
        if not env_path.exists():
            continue
        with env_path.open("r", encoding="utf-8") as f:
            for line in f:
                raw = line.strip()
                if not raw or raw.startswith("#") or "=" not in raw:
                    continue
                key, value = raw.split("=", 1)
                key = key.strip()
                value = value.strip()
                if key and key not in os.environ:
                    os.environ[key] = value
        print(f"[*] Loaded .env from: {env_path}", file=sys.stderr)
        return


def pick_env(*keys: str) -> str:
    for key in keys:
        val = os.getenv(key, "").strip()
        if val:
            return val
    return ""


def is_access_denied_html(html: str) -> bool:
    text = (html or "")
    hints = [
        "提示信息",
        "您無權",
        "您无权",
        "尚未登錄",
        "尚未登录",
        "需要先登入",
        "请先登录",
    ]
    return any(h in text for h in hints)


def extract_seccode_idhash(html: str) -> str:
    match = re.search(r"seccode_([A-Za-z0-9]+)", html or "")
    return match.group(1) if match else ""


def fetch_captcha_image(session: requests.Session, idhash: str, referer_url: str) -> Optional[Path]:
    if not idhash:
        return None
    captcha_url = f"{BASE_URL}/misc.php?mod=seccode&update={int(time.time())}&idhash={idhash}"
    try:
        resp = session.get(
            captcha_url,
            timeout=TIMEOUT,
            headers={"Referer": referer_url, "User-Agent": "Mozilla/5.0"},
        )
        ctype = (resp.headers.get("Content-Type") or "").lower()
        if resp.status_code != 200 or "image" not in ctype:
            return None
        CAPTCHA_IMAGE_PATH.write_bytes(resp.content)
        return CAPTCHA_IMAGE_PATH
    except Exception:
        return None


def get_captcha_code() -> str:
    env_code = pick_env("BBS_CAPTCHA", "X1069_CAPTCHA", "TT1069X_CAPTCHA")
    if env_code:
        return env_code
    if sys.stdin is None or not sys.stdin.isatty():
        return ""
    try:
        return input("請輸入驗證碼（captcha_1069x.png）: ").strip()
    except Exception:
        return ""


def create_session() -> requests.Session:
    session = requests.Session()
    session.headers.update({
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
    })

    retry = Retry(
        total=3,
        backoff_factor=0.6,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET", "POST"],
    )
    adapter = HTTPAdapter(max_retries=retry)
    session.mount("http://", adapter)
    session.mount("https://", adapter)
    return session


def load_cookie_from_env(session: requests.Session) -> None:
    cookie_raw = pick_env("X1069_COOKIE", "TT1069X_COOKIE", "BBS1069X_COOKIE", "BBS_COOKIE")
    if not cookie_raw:
        return
    for pair in cookie_raw.split(";"):
        pair = pair.strip()
        if not pair or "=" not in pair:
            continue
        key, value = pair.split("=", 1)
        session.cookies.set(key.strip(), value.strip(), domain="bbs.1069x.ru")
    print("[*] Loaded cookies from X1069_COOKIE", file=sys.stderr)


def try_login(session: requests.Session) -> bool:
    username = pick_env("X1069_ACCOUNT", "TT1069X_ACCOUNT", "BBS1069X_ACCOUNT", "BBS_ACCOUNT")
    password = pick_env("X1069_PASSWORD", "TT1069X_PASSWORD", "BBS1069X_PASSWORD", "BBS_PASSWORD")
    if not username or not password:
        return False

    try:
        login_page = session.get(
            f"{BASE_URL}/member.php?mod=logging&action=login",
            timeout=TIMEOUT,
        )
        if login_page.status_code != 200:
            return False

        login_html = login_page.text
        soup = BeautifulSoup(login_html, "html.parser")
        form = soup.find("form", attrs={"name": "login"})
        if not form:
            form = soup.find("form", id=re.compile(r"^loginform_"))
        if not form:
            return False

        seccode_idhash = extract_seccode_idhash(login_html)
        captcha_code = ""
        if seccode_idhash:
            image_path = fetch_captcha_image(
                session,
                seccode_idhash,
                f"{BASE_URL}/member.php?mod=logging&action=login",
            )
            if image_path:
                print(f"[*] Captcha image saved: {image_path}", file=sys.stderr)
                captcha_code = get_captcha_code()
            else:
                print("[!] Captcha required but image fetch failed", file=sys.stderr)

        action = (form.get("action") or "").replace("&amp;", "&")
        if not action:
            action = "member.php?mod=logging&action=login&loginsubmit=yes"
        post_url = urljoin(BASE_URL + "/", action)

        payload = {}
        for hidden in form.find_all("input", {"type": "hidden"}):
            name = hidden.get("name")
            if name:
                payload[name] = hidden.get("value", "")

        payload.update({
            "username": username,
            "password": password,
            "questionid": "0",
            "answer": "",
            "cookietime": "2592000",
            "loginsubmit": "true",
        })

        if seccode_idhash:
            payload["seccodehash"] = seccode_idhash
            payload["seccodemodid"] = "member::logging"
            payload["seccodeverify"] = captcha_code

        session.post(post_url, data=payload, timeout=TIMEOUT, allow_redirects=True)
        check = session.get(TARGET_FORUM_URL, timeout=TIMEOUT)
        check_text = check.text if check.status_code == 200 else ""
        has_login_marker = (
            "action=logout" in check_text
            or "home.php?mod=space" in check_text
            or f"{username}" in check_text
        )
        if check.status_code == 200 and not is_access_denied_html(check_text) and has_login_marker:
            print(f"[*] Login success: {username}", file=sys.stderr)
            return True
    except Exception:
        return False

    return False


def is_noise_image_url(url: str) -> bool:
    lower_url = (url or "").lower()
    return any(h in lower_url for h in IMAGE_NOISE_HINTS)


def is_image_url(url: str) -> bool:
    lower_url = url.lower()
    return any(keyword in lower_url for keyword in IMAGE_HINT_KEYWORDS)


def is_video_url(url: str) -> bool:
    lower_url = url.lower()
    return any(keyword in lower_url for keyword in VIDEO_HINT_KEYWORDS)


def get_post_content_blocks(soup: BeautifulSoup) -> List:
    blocks: List = []
    seen_ids: Set[int] = set()
    selectors = [
        'div[id^="postmessage_"]',
        "td.t_f",
        "div.t_f",
        "div.pct",
        "div.pcb",
    ]

    for selector in selectors:
        for node in soup.select(selector):
            key = id(node)
            if key in seen_ids:
                continue
            seen_ids.add(key)
            blocks.append(node)

    return blocks if blocks else [soup]


def normalize_thread_url(href: str) -> Optional[str]:
    if not href:
        return None
    href = href.replace("&amp;", "&").strip()
    full = urljoin(BASE_URL + "/", href)

    # 強制標準化為帖子第一頁（去除 page 等參數）
    tid_match = re.search(r"tid=(\d+)", full)
    if tid_match:
        return f"{BASE_URL}/forum.php?mod=viewthread&tid={tid_match.group(1)}"

    thread_match = re.search(r"thread-(\d+)-\d+-\d+\.html", full)
    if thread_match:
        return f"{BASE_URL}/forum.php?mod=viewthread&tid={thread_match.group(1)}"

    if "mod=redirect" in full:
        m = re.search(r"tid=(\d+)", full)
        if m:
            return f"{BASE_URL}/forum.php?mod=viewthread&tid={m.group(1)}"

    return full


def build_forum_base_url(fid: int) -> str:
    return f"{BASE_URL}/forum.php?mod=forumdisplay&fid={fid}"


def extract_thread_links_from_page(html: str) -> List[Tuple[str, str]]:
    soup = BeautifulSoup(html, "html.parser")
    results: List[Tuple[str, str]] = []
    seen: Set[str] = set()

    for a in soup.find_all("a", href=True):
        href = (a.get("href") or "").strip()
        title = a.get_text(" ", strip=True)
        if not title:
            continue

        is_thread = (
            "mod=viewthread" in href
            or re.search(r"thread-\d+-\d+-\d+\.html", href) is not None
            or re.search(r"forum\.php\?[^\s]*tid=\d+", href) is not None
        )
        if not is_thread:
            continue

        if title.lower() == "new" or re.match(r"^\d{4}-\d{1,2}-\d{1,2}", title):
            continue

        full = normalize_thread_url(href)
        if not full:
            continue

        m = re.search(r"tid=(\d+)", full)
        key = m.group(1) if m else full
        if key in seen:
            continue
        seen.add(key)
        results.append((title, full))

    return results


def build_forum_page_url(fid: int, page: int) -> str:
    forum_base_url = build_forum_base_url(fid)
    if page <= 1:
        return forum_base_url
    return f"{forum_base_url}&page={page}"


def discover_max_pages(soup: BeautifulSoup) -> int:
    pages = 1
    for a in soup.find_all("a", href=True):
        href = (a.get("href") or "").replace("&amp;", "&")
        if "forumdisplay" not in href:
            continue
        parsed = urlparse(urljoin(BASE_URL + "/", href))
        q = parse_qs(parsed.query)
        vals = q.get("page", [])
        if vals and vals[0].isdigit():
            pages = max(pages, int(vals[0]))
    if MAX_PAGES is not None:
        return min(pages, MAX_PAGES)
    return pages


def extract_media_links_from_thread(session: requests.Session, thread_url: str) -> Dict[str, List[str]]:
    media = {"images": [], "videos": []}
    seen_images: Set[str] = set()
    seen_videos: Set[str] = set()

    try:
        resp = session.get(thread_url, timeout=TIMEOUT)
        if resp.status_code != 200:
            return media

        soup = BeautifulSoup(resp.text, "html.parser")
        blocks = get_post_content_blocks(soup)

        def add_candidate(raw_url: str) -> None:
            if not raw_url:
                return
            candidate = raw_url.replace("&amp;", "&").strip('"\'()[]{}<>.,;')
            if not candidate.startswith("http"):
                candidate = urljoin(BASE_URL + "/", candidate)

            if is_image_url(candidate) and candidate not in seen_images and not is_noise_image_url(candidate):
                seen_images.add(candidate)
                media["images"].append(candidate)

            if is_video_url(candidate) and candidate not in seen_videos:
                seen_videos.add(candidate)
                media["videos"].append(candidate)

            if "attachment.php" in candidate and candidate not in seen_images and candidate not in seen_videos:
                if re.search(r"(mp4|m3u8|mov|mkv|avi|wmv|flv)\b", candidate.lower()):
                    seen_videos.add(candidate)
                    media["videos"].append(candidate)
                elif not is_noise_image_url(candidate):
                    seen_images.add(candidate)
                    media["images"].append(candidate)

        for block in blocks:
            for tag in block.find_all(True):
                for attr in ("href", "src", "data-src", "file", "flashvars", "zoomfile"):
                    val = tag.get(attr)
                    if isinstance(val, str):
                        add_candidate(val)

            text = block.get_text("\n", strip=False)
            for raw in re.findall(r"https?://[^\s<>\"']+", text):
                add_candidate(raw)

    except Exception:
        return media

    return media


def crawl_forum() -> List[Dict[str, object]]:
    session = create_session()
    load_cookie_from_env(session)
    login_ok = try_login(session)
    if not login_ok:
        print("[!] Login validation not passed; will still try with current cookies/session", file=sys.stderr)

    max_threads = MAX_THREADS
    max_threads_env = pick_env("BBS_MAX_THREADS", "X1069_MAX_THREADS")
    if max_threads_env.isdigit():
        max_threads = max(1, int(max_threads_env))

    target_fids = TARGET_FORUM_FIDS
    fids_env = pick_env("X1069_TARGET_FIDS", "BBS_TARGET_FIDS")
    if fids_env:
        parsed_fids: List[int] = []
        for raw in re.split(r"[\s,;]+", fids_env.strip()):
            if raw.isdigit():
                parsed_fids.append(int(raw))
        if parsed_fids:
            target_fids = parsed_fids

    print(f"[*] Target forums: fids={target_fids}", file=sys.stderr)

    all_threads: List[Tuple[str, str]] = []
    seen_thread_keys: Set[str] = set()

    for fid in target_fids:
        first = session.get(build_forum_page_url(fid, 1), timeout=TIMEOUT)
        if first.status_code != 200:
            print(f"[!] Skip fid={fid}, status={first.status_code}", file=sys.stderr)
            continue
        if is_access_denied_html(first.text):
            print(
                f"[!] Access denied for fid={fid}. Please use valid account permissions or set BBS_COOKIE/X1069_COOKIE.",
                file=sys.stderr,
            )
            continue

        first_soup = BeautifulSoup(first.text, "html.parser")
        max_pages = discover_max_pages(first_soup)
        max_pages_env = pick_env("BBS_MAX_PAGES", "X1069_MAX_PAGES")
        if max_pages_env.isdigit():
            max_pages = max(1, min(int(max_pages_env), max_pages))

        print(f"[*] Target forum: fid={fid}, pages={max_pages}", file=sys.stderr)

        for page in range(1, max_pages + 1):
            page_url = build_forum_page_url(fid, page)
            print(f"[*] Scanning forum fid={fid} page {page}/{max_pages}: {page_url}", file=sys.stderr)

            resp = first if page == 1 else session.get(page_url, timeout=TIMEOUT)
            if resp.status_code != 200:
                break

            links = extract_thread_links_from_page(resp.text)
            page_add = 0
            for title, url in links:
                m = re.search(r"tid=(\d+)", url)
                key = m.group(1) if m else url
                if key in seen_thread_keys:
                    continue
                seen_thread_keys.add(key)
                all_threads.append((title, url))
                page_add += 1
                if max_threads is not None and len(all_threads) >= max_threads:
                    break

            print(f"    [+] Found {page_add} new thread links (total={len(all_threads)})", file=sys.stderr)
            if page_add == 0 or (max_threads is not None and len(all_threads) >= max_threads):
                break
            time.sleep(PAGE_DELAY)

        if max_threads is not None and len(all_threads) >= max_threads:
            break

    results: List[Dict[str, object]] = []
    for idx, (title, thread_url) in enumerate(all_threads, 1):
        print(f"[*] Thread {idx}/{len(all_threads)}: {title[:60]}", file=sys.stderr)
        try:
            media = extract_media_links_from_thread(session, thread_url)
        except KeyboardInterrupt:
            print("[!] Interrupted while crawling thread pages; preserving partial results", file=sys.stderr)
            break
        except Exception as exc:
            print(f"[!] Skip thread due to error: {exc}", file=sys.stderr)
            continue

        if media["images"] or media["videos"]:
            results.append(
                {
                    "title": title,
                    "thread_url": thread_url,
                    "image_links": media["images"],
                    "video_links": media["videos"],
                }
            )
        try:
            time.sleep(THREAD_DELAY)
        except KeyboardInterrupt:
            print("[!] Interrupted during delay; preserving partial results", file=sys.stderr)
            break

    return results


def _chunk(items: List[Dict[str, object]], chunk_size: int) -> List[List[Dict[str, object]]]:
    return [items[i:i + chunk_size] for i in range(0, len(items), chunk_size)]


def _canonicalize_thread_url(url: str) -> str:
    candidate = (url or "").strip()
    if not candidate:
        return ""
    full = urljoin(BASE_URL + "/", candidate.replace("&amp;", "&"))
    parsed = urlparse(full)

    tid = ""
    query = parse_qs(parsed.query)
    if query.get("tid"):
        tid = query["tid"][0]
    else:
        tid_match = re.search(r"thread-(\d+)-\d+-\d+\.html", full)
        if tid_match:
            tid = tid_match.group(1)

    if not tid:
        return full

    base_parsed = urlparse(BASE_URL)
    scheme = parsed.scheme or base_parsed.scheme
    netloc = parsed.netloc or base_parsed.netloc
    return f"{scheme}://{netloc}/forum.php?mod=viewthread&tid={tid}"


def _normalize_items(items: List[Dict[str, object]]) -> List[Dict[str, object]]:
    normalized: List[Dict[str, object]] = []
    for item in items:
        normalized.append(
            {
                "title": str(item.get("title", "")),
                "thread_url": _canonicalize_thread_url(str(item.get("thread_url", ""))),
                "image_links": [str(x) for x in item.get("image_links", [])],
                "video_links": [str(x) for x in item.get("video_links", [])],
            }
        )
    return normalized


def read_existing_bundle_from_subdir(data_dir: Path, chunk_subdir: Optional[str] = None) -> List[Dict[str, object]]:
    chunks_dir = data_dir / "chunks"
    if chunk_subdir:
        chunks_dir = chunks_dir / chunk_subdir

    manifest_path = chunks_dir / "manifest.json"
    if not manifest_path.exists():
        return []

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception:
        return []

    all_items: List[Dict[str, object]] = []
    for filename in manifest.get("chunk_files", []):
        path = chunks_dir / str(filename)
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                all_items.extend(data)
        except Exception:
            continue

    return _normalize_items(all_items)


def merge_dedup_items(
    existing: List[Dict[str, object]],
    incoming: List[Dict[str, object]],
) -> List[Dict[str, object]]:
    merged_map: Dict[str, Dict[str, object]] = {}
    order: List[str] = []

    def build_merge_key(normalized_item: Dict[str, object]) -> str:
        thread_url = str(normalized_item.get("thread_url", "")).strip()
        if thread_url:
            return thread_url

        title = str(normalized_item.get("title", "")).strip()
        image_links = sorted([str(x) for x in normalized_item.get("image_links", [])])
        video_links = sorted([str(x) for x in normalized_item.get("video_links", [])])
        fingerprint = json.dumps(
            {
                "title": title,
                "image_links": image_links,
                "video_links": video_links,
            },
            ensure_ascii=False,
        )
        return fingerprint

    def upsert(item: Dict[str, object]) -> None:
        normalized_item = {
            "title": str(item.get("title", "")),
            "thread_url": _canonicalize_thread_url(str(item.get("thread_url", ""))),
            "image_links": [str(x) for x in item.get("image_links", [])],
            "video_links": [str(x) for x in item.get("video_links", [])],
        }
        key = build_merge_key(normalized_item)
        if not key:
            return

        if key not in merged_map:
            merged_map[key] = normalized_item
            order.append(key)
            return

        current = merged_map[key]
        if not current["title"] and normalized_item["title"]:
            current["title"] = normalized_item["title"]

        current["image_links"] = list(dict.fromkeys(current["image_links"] + normalized_item["image_links"]))
        current["video_links"] = list(dict.fromkeys(current["video_links"] + normalized_item["video_links"]))

    for item in existing:
        upsert(item)
    for item in incoming:
        upsert(item)

    return [merged_map[key] for key in order]


def write_chunks_only(
    items: List[Dict[str, object]],
    data_dir: Path,
    chunk_size: int,
    chunk_subdir: Optional[str] = None,
    force_reset: bool = False,
) -> Path:
    chunks_dir = data_dir / "chunks"
    if chunk_subdir:
        chunks_dir = chunks_dir / chunk_subdir
    chunks_dir.mkdir(parents=True, exist_ok=True)

    if force_reset or not chunk_subdir:
        for old in chunks_dir.glob("chunk-*.json"):
            old.unlink(missing_ok=True)
        (chunks_dir / "manifest.json").unlink(missing_ok=True)

    clean_results = _normalize_items(items)

    chunk_files: List[str] = []
    for idx, batch in enumerate(_chunk(clean_results, chunk_size), start=1):
        name = f"chunk-{idx:04d}.json"
        (chunks_dir / name).write_text(json.dumps(batch, ensure_ascii=False), encoding="utf-8")
        chunk_files.append(name)

    manifest = {
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total_threads": len(clean_results),
        "total_images": sum(len(x.get("image_links", [])) for x in clean_results),
        "total_videos": sum(len(x.get("video_links", [])) for x in clean_results),
        "chunk_size": chunk_size,
        "total_chunks": len(chunk_files),
        "chunk_files": chunk_files,
    }
    (chunks_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    return chunks_dir


def main() -> None:
    parser = argparse.ArgumentParser(description='1069x fid=15 media crawler')
    parser.add_argument(
        '--output-dir',
        default=str(PROJECT_DIR / INDEX_DATA_DIR),
        help='JSON output data directory (default: playwright/index_data)',
    )
    args = parser.parse_args()

    load_env_file()

    output_data_dir = Path(args.output_dir)
    if not output_data_dir.is_absolute():
        output_data_dir = (Path.cwd() / output_data_dir).resolve()

    print("[*] Starting dedicated crawler for bbs.1069x.ru fid=15", file=sys.stderr)
    results = crawl_forum()

    if not results:
        print("[!] No media links found from fid=15", file=sys.stderr)
        sys.exit(1)

    run_timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_1069x")
    output_chunks_dir = write_chunks_only(
        results,
        output_data_dir,
        INDEX_CHUNK_SIZE,
        chunk_subdir=run_timestamp,
    )

    existing_merged = read_existing_bundle_from_subdir(output_data_dir, "merged")
    merged_results = merge_dedup_items(existing_merged, results)
    merged_dir = write_chunks_only(
        merged_results,
        output_data_dir,
        INDEX_CHUNK_SIZE,
        chunk_subdir="merged",
        force_reset=True,
    )
    print(
        f"[+] Done: JSON chunks only at {output_chunks_dir} (threads with media={len(results)})",
        file=sys.stderr,
    )
    print(
        f"[+] Merged dataset updated at {merged_dir} (existing={len(existing_merged)}, incoming={len(results)}, merged={len(merged_results)})",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
