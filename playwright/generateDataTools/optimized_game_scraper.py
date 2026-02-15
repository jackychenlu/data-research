#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TT1069 遊戲區媒體索引爬蟲

功能：
- 登入論壇
- 掃描討論版主題（目前第一頁）
- 擷取每帖圖片/影片連結
- 僅輸出 JSON chunks + manifest（含 merged）
"""

import os
import sys
import re
import time
import json
import argparse
from datetime import datetime
from pathlib import Path
from typing import List, Tuple, Dict, Optional
from urllib.parse import parse_qs, urljoin, urlparse

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from bs4 import BeautifulSoup

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_DIR = SCRIPT_DIR.parent


# ========== 配置區域 ==========

# 論壇基本配置
FORUM_BASE_URL = "https://www.tt1069.com/bbs"
START_FORUM_URL = f"{FORUM_BASE_URL}/forum-16-1.html"

# 編碼列表 (優先級順序)
ENCODINGS = ['big5', 'gb2312', 'gbk', 'utf-8']

# 超時設置
TIMEOUT = 15

# 重試策略
MAX_RETRIES = 3
BACKOFF_FACTOR = 0.5

# 頁面延遲 (秒)
PAGE_DELAY = 2

# 子頁抓取延遲（秒）
THREAD_DELAY = 0.8

# 討論版與帖子分頁限制（先只爬第一頁，便於快速驗證）
MAX_FORUMDISPLAY_PAGES: Optional[int] = None
MAX_THREADS_PER_FORUM: Optional[int] = None
MAX_TOTAL_THREADS: Optional[int] = None

# 前端分塊輸出設定
INDEX_DATA_DIR = "index_data"
INDEX_CHUNK_SIZE = 120

# 影片連結判定關鍵字
VIDEO_HINT_KEYWORDS = [
    '.mp4', '.m3u8', '.mov', '.avi', '.wmv', '.flv', '.mkv', '.webm',
    'stream', 'video', 'playvid',
]

IMAGE_HINT_KEYWORDS = [
    '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg',
    'image', 'img', 'photo', 'pic',
]

IMAGE_NOISE_HINTS = [
    '/ucenter/data/avatar/',
    '/bbs/static/image/common/',
    '/bbs/static/image/smiley/',
    '/bbs/static/image/editor/',
    '/bbs/static/image/filetype/',
    '/bbs/static/image/hrline/',
]


# ========== 環境變數載入 ==========

def load_env():
    """Load .env file from multiple possible locations"""
    env_paths = [
        Path('.') / '.env',
        Path(__file__).parent / '.env',
        Path(__file__).parent.parent / '.env',
        Path('d:\\maple\\AI\\skillTest\\.env'),  # Windows fallback
    ]
    
    for env_path in env_paths:
        if env_path.exists():
            print(f"[*] Loading .env from: {env_path}", file=sys.stderr)
            with open(env_path, 'r', encoding='utf-8') as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith('#') and '=' in line:
                        key, value = line.split('=', 1)
                        os.environ[key.strip()] = value.strip()
            return
    
    print("[!] Warning: .env file not found", file=sys.stderr)


# ========== 會話管理 ==========

def create_session() -> requests.Session:
    """Create a requests session with proper headers and retry strategy"""
    session = requests.Session()
    
    # 設置用戶代理和語言偏好
    session.headers.update({
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
    })
    
    # 設置重試策略
    retry_strategy = Retry(
        total=MAX_RETRIES,
        backoff_factor=BACKOFF_FACTOR,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET", "POST"]
    )
    
    adapter = HTTPAdapter(max_retries=retry_strategy)
    session.mount('http://', adapter)
    session.mount('https://', adapter)
    
    return session


def detect_encoding(response: requests.Response) -> str:
    """Auto-detect the best encoding for the response"""
    # 嘗試從 Content-Type 頭獲取
    if 'charset' in response.headers.get('content-type', '').lower():
        charset = re.search(r'charset=(\S+)', response.headers['content-type'], re.I)
        if charset:
            return charset.group(1)
    
    # 嘗試各種編碼
    for encoding in ENCODINGS:
        try:
            response.encoding = encoding
            # 檢查是否包含 viewthread (論壇內容指示)
            if 'viewthread' in response.text[:10000]:
                return encoding
        except:
            continue
    
    # 預設使用 big5 (論壇常用)
    return 'big5'


# ========== 登錄 ==========

def login(session: requests.Session, username: str, password: str) -> bool:
    """
    嘗試登錄論壇 (某些論壇可能需要)
    
    Returns:
        True 如果登錄成功或被跳過, False 如果有錯誤
    """
    try:
        login_url = f"{FORUM_BASE_URL}/member.php"

        print("[*] Accessing login page...", file=sys.stderr)
        resp = session.get(
            login_url,
            params={'mod': 'logging', 'action': 'login'},
            timeout=TIMEOUT
        )

        if resp.status_code != 200:
            print(f"[!] Could not access login page (HTTP {resp.status_code})", file=sys.stderr)
            return False

        resp.encoding = detect_encoding(resp)
        soup = BeautifulSoup(resp.text, 'html.parser')

        login_form = soup.find('form', attrs={'name': 'login'})
        if not login_form:
            login_form = soup.find('form', id=re.compile(r'^loginform_'))
        if not login_form:
            print("[!] Login form not found", file=sys.stderr)
            return False

        action = (login_form.get('action') or '').replace('&amp;', '&')
        if not action:
            action = 'member.php?mod=logging&action=login&loginsubmit=yes'
        post_url = urljoin(FORUM_BASE_URL + '/', action)

        login_data = {}
        for hidden in login_form.find_all('input', {'type': 'hidden'}):
            name = hidden.get('name')
            if name:
                login_data[name] = hidden.get('value', '')

        login_data.update({
            'username': username,
            'password': password,
            'questionid': '0',
            'answer': '',
            'cookietime': '2592000',
            'loginsubmit': 'true',
        })

        print("[*] Submitting login credentials...", file=sys.stderr)
        resp = session.post(
            post_url,
            data=login_data,
            timeout=TIMEOUT,
            allow_redirects=True,
            headers={'Referer': f"{FORUM_BASE_URL}/forum.php"}
        )
        resp.encoding = detect_encoding(resp)

        verify_resp = session.get(START_FORUM_URL, timeout=TIMEOUT)
        verify_resp.encoding = detect_encoding(verify_resp)

        if '抱歉，您尚未登錄，沒有權限訪問該版塊' in verify_resp.text:
            print("[!] Login failed: still unauthorized", file=sys.stderr)
            return False

        print("[+] Login successful", file=sys.stderr)
        return True

    except Exception as e:
        print(f"[!] Login error: {e}", file=sys.stderr)
        return False


def is_video_url(url: str) -> bool:
    """Heuristic check whether URL is likely a video/media link."""
    lower_url = url.lower()
    return any(keyword in lower_url for keyword in VIDEO_HINT_KEYWORDS)


def is_image_url(url: str) -> bool:
    """Heuristic check whether URL is likely an image link."""
    lower_url = url.lower()
    return any(keyword in lower_url for keyword in IMAGE_HINT_KEYWORDS)


def is_noise_image_url(url: str) -> bool:
    """Filter out forum UI/avatar/smiley noise images."""
    lower_url = (url or '').lower()
    return any(hint in lower_url for hint in IMAGE_NOISE_HINTS)


def get_post_content_blocks(soup: BeautifulSoup) -> List:
    """Get likely post-content blocks; fallback to whole page if not found."""
    blocks: List = []
    seen_ids = set()
    selectors = [
        'div[id^="postmessage_"]',
        'td.t_f',
        'div.t_f',
        'div.pct',
        'div.pcb',
    ]

    for selector in selectors:
        for node in soup.select(selector):
            key = id(node)
            if key in seen_ids:
                continue
            seen_ids.add(key)
            blocks.append(node)

    return blocks if blocks else [soup]


def build_forumdisplay_page_url(base_url: str, page: int) -> str:
    """Build page URL for forumdisplay pages."""
    if page <= 1:
        return base_url
    if 'page=' in base_url:
        return re.sub(r'([?&])page=\d+', rf'\1page={page}', base_url)
    if re.search(r'forum-\d+-\d+\.html$', base_url):
        return re.sub(r'forum-(\d+)-\d+\.html$', rf'forum-\1-{page}.html', base_url)
    sep = '&' if '?' in base_url else '?'
    return f"{base_url}{sep}page={page}"


def extract_thread_links_from_forumdisplay(
    session: requests.Session,
    forum_url: str,
    max_pages: Optional[int] = MAX_FORUMDISPLAY_PAGES,
) -> List[Tuple[str, str]]:
    """Extract thread links from a forumdisplay URL across multiple pages."""
    results: List[Tuple[str, str]] = []
    seen = set()

    page = 1
    while True:
        if max_pages is not None and page > max_pages:
            break

        page_url = build_forumdisplay_page_url(forum_url, page)
        resp = session.get(page_url, timeout=TIMEOUT)
        if resp.status_code != 200:
            break

        resp.encoding = detect_encoding(resp)
        if '抱歉，您尚未登錄，沒有權限訪問該版塊' in resp.text:
            break

        soup = BeautifulSoup(resp.text, 'html.parser')
        page_count = 0
        for a in soup.find_all('a', href=True):
            href = (a.get('href') or '').replace('&amp;', '&').strip()
            is_thread = (
                'mod=viewthread' in href
                or re.search(r'thread-\d+-\d+-\d+\.html', href) is not None
                or re.search(r'forum\.php\?[^\s]*tid=\d+', href) is not None
            )
            if not is_thread:
                continue
            title = a.get_text(' ', strip=True)
            if not title:
                continue

            if title.lower() == 'new' or re.match(r'^\d{4}-\d{1,2}-\d{1,2}', title):
                continue
            if re.match(r'^\d+$', title):
                continue

            full = urljoin(FORUM_BASE_URL + '/', href)
            tid_match = re.search(r'tid=(\d+)', full)
            thread_match = re.search(r'thread-(\d+)-\d+-\d+\.html', full)

            thread_id = None
            if tid_match:
                thread_id = tid_match.group(1)
            elif thread_match:
                thread_id = thread_match.group(1)

            if thread_id:
                # 統一只抓帖子第一頁
                full = f"{FORUM_BASE_URL}/forum.php?mod=viewthread&tid={thread_id}"

            key = thread_id if thread_id else full
            if key in seen:
                continue
            seen.add(key)
            results.append((title, full))
            page_count += 1
            if MAX_THREADS_PER_FORUM is not None and len(results) >= MAX_THREADS_PER_FORUM:
                break

        if page_count == 0 or (MAX_THREADS_PER_FORUM is not None and len(results) >= MAX_THREADS_PER_FORUM):
            break

        page += 1
        time.sleep(PAGE_DELAY)

    return results


def extract_media_links_from_thread(session: requests.Session, thread_url: str) -> Dict[str, List[str]]:
    """Extract image/video links from a thread page (index only, no downloading)."""
    media = {'images': [], 'videos': []}
    try:
        resp = session.get(thread_url, timeout=TIMEOUT)
        if resp.status_code != 200:
            return media

        resp.encoding = detect_encoding(resp)
        soup = BeautifulSoup(resp.text, 'html.parser')
        content_blocks = get_post_content_blocks(soup)
        seen_images = set()
        seen_videos = set()

        def add_candidate(raw_url: str):
            if not raw_url:
                return
            candidate = raw_url.replace('&amp;', '&').strip('"\'()[]{}<>.,;')
            if not candidate.startswith('http'):
                candidate = urljoin(FORUM_BASE_URL + '/', candidate)
            if is_image_url(candidate) and candidate not in seen_images and not is_noise_image_url(candidate):
                seen_images.add(candidate)
                media['images'].append(candidate)
            if is_video_url(candidate) and candidate not in seen_videos:
                seen_videos.add(candidate)
                media['videos'].append(candidate)

            # 常見附件連結（副檔名不明時先保留）
            if 'attachment.php' in candidate and candidate not in seen_images and candidate not in seen_videos:
                if re.search(r'(mp4|m3u8|mov|mkv|avi|wmv|flv)\b', candidate.lower()):
                    seen_videos.add(candidate)
                    media['videos'].append(candidate)
                else:
                    if not is_noise_image_url(candidate):
                        seen_images.add(candidate)
                        media['images'].append(candidate)

        for block in content_blocks:
            for tag in block.find_all(True):
                for attr in ('href', 'src', 'data-src', 'file', 'flashvars', 'zoomfile'):
                    val = tag.get(attr)
                    if isinstance(val, str):
                        add_candidate(val)

                if tag.name == 'img':
                    for attr in ('src', 'data-src', 'zoomfile'):
                        val = tag.get(attr)
                        if isinstance(val, str):
                            candidate = val.replace('&amp;', '&').strip('"\'()[]{}<>.,;')
                            if not candidate.startswith('http'):
                                candidate = urljoin(FORUM_BASE_URL + '/', candidate)
                            if candidate not in seen_images and not is_noise_image_url(candidate):
                                seen_images.add(candidate)
                                media['images'].append(candidate)

            block_text = block.get_text('\n', strip=False)
            for raw in re.findall(r'https?://[^\s<>"\']+', block_text):
                add_candidate(raw)

    except Exception:
        return media

    return media


def scrape_forum_media_index(session: requests.Session) -> List[Dict[str, object]]:
    """Crawl forum homepage -> forumdisplay pages -> threads; index image/video links."""
    forum_urls = [START_FORUM_URL]
    print(f"[*] Found {len(forum_urls)} forum sections", file=sys.stderr)

    all_results: List[Dict[str, object]] = []
    seen_threads = set()

    for idx, forum_url in enumerate(forum_urls, 1):
        print(f"[*] Scanning section {idx}/{len(forum_urls)}: {forum_url}", file=sys.stderr)
        thread_links = extract_thread_links_from_forumdisplay(session, forum_url)

        if not thread_links:
            print(
                "[!] 第一頁沒有抓到任何主題連結，視為異常（可能未登入、被擋或頁面結構改變）",
                file=sys.stderr,
            )
            return []

        section_total = len(thread_links)
        section_progress = 0

        for title, thread_url in thread_links:
            section_progress += 1
            tid_match = re.search(r'tid=(\d+)', thread_url)
            key = tid_match.group(1) if tid_match else thread_url
            if key in seen_threads:
                continue

            print(
                f"[*] Thread {section_progress}/{section_total}: {title[:60]}",
                file=sys.stderr,
            )

            seen_threads.add(key)

            media = extract_media_links_from_thread(session, thread_url)
            if media['images'] or media['videos']:
                all_results.append({
                    'title': title,
                    'thread_url': thread_url,
                    'image_links': media['images'],
                    'video_links': media['videos'],
                })

            if MAX_TOTAL_THREADS is not None and len(seen_threads) >= MAX_TOTAL_THREADS:
                print(f"[*] Reached MAX_TOTAL_THREADS={MAX_TOTAL_THREADS}", file=sys.stderr)
                return all_results

            time.sleep(THREAD_DELAY)

    return all_results


# ========== JSON 輸出 ==========

def _chunk(items: List[Dict[str, object]], chunk_size: int) -> List[List[Dict[str, object]]]:
        return [items[i:i + chunk_size] for i in range(0, len(items), chunk_size)]


def _canonicalize_thread_url(url: str) -> str:
    candidate = (url or '').strip()
    if not candidate:
        return ''
    full = urljoin(FORUM_BASE_URL + '/', candidate.replace('&amp;', '&'))
    parsed = urlparse(full)

    tid = ''
    query = parse_qs(parsed.query)
    if query.get('tid'):
        tid = query['tid'][0]
    else:
        tid_match = re.search(r'thread-(\d+)-\d+-\d+\.html', full)
        if tid_match:
            tid = tid_match.group(1)

    if not tid:
        return full

    base_parsed = urlparse(FORUM_BASE_URL)
    scheme = parsed.scheme or base_parsed.scheme
    netloc = parsed.netloc or base_parsed.netloc
    return f'{scheme}://{netloc}/forum.php?mod=viewthread&tid={tid}'


def write_json_chunks_only(
        results: List[Dict[str, object]],
        data_dir: str = INDEX_DATA_DIR,
        chunk_size: int = INDEX_CHUNK_SIZE,
        base_dir: Optional[Path] = None,
        chunk_subdir: Optional[str] = None,
    force_reset: bool = False,
) -> Path:
    """Write JSON chunks + manifest only (no index.html / assets)."""
    root_dir = base_dir or SCRIPT_DIR
    data_root = root_dir / data_dir
    chunks_dir = data_root / 'chunks'
    if chunk_subdir:
        chunks_dir = chunks_dir / chunk_subdir
    chunks_dir.mkdir(parents=True, exist_ok=True)

    if force_reset or not chunk_subdir:
        for old_chunk in chunks_dir.glob('chunk-*.json'):
            old_chunk.unlink(missing_ok=True)
        (chunks_dir / 'manifest.json').unlink(missing_ok=True)

    clean_results = _normalize_items(results)

    chunk_files = []
    for idx, batch in enumerate(_chunk(clean_results, chunk_size), start=1):
        filename = f'chunk-{idx:04d}.json'
        (chunks_dir / filename).write_text(
            json.dumps(batch, ensure_ascii=False),
            encoding='utf-8',
        )
        chunk_files.append(filename)

    manifest = {
        'generated_at': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        'total_threads': len(clean_results),
        'total_images': sum(len(x['image_links']) for x in clean_results),
        'total_videos': sum(len(x['video_links']) for x in clean_results),
        'chunk_size': chunk_size,
        'total_chunks': len(chunk_files),
        'chunk_files': chunk_files,
    }
    (chunks_dir / 'manifest.json').write_text(
        json.dumps(manifest, ensure_ascii=False),
        encoding='utf-8',
    )

    return chunks_dir


def _normalize_items(items: List[Dict[str, object]]) -> List[Dict[str, object]]:
    normalized: List[Dict[str, object]] = []
    for item in items:
        normalized.append({
            'title': str(item.get('title', '')),
            'thread_url': _canonicalize_thread_url(str(item.get('thread_url', ''))),
            'image_links': [str(x) for x in item.get('image_links', [])],
            'video_links': [str(x) for x in item.get('video_links', [])],
        })
    return normalized


def read_existing_bundle(
        data_dir: str = INDEX_DATA_DIR,
        base_dir: Optional[Path] = None,
        chunk_subdir: Optional[str] = None,
) -> List[Dict[str, object]]:
    root_dir = base_dir or SCRIPT_DIR
    chunks_dir = root_dir / data_dir / 'chunks'
    if chunk_subdir:
        chunks_dir = chunks_dir / chunk_subdir

    manifest_path = chunks_dir / 'manifest.json'
    if not manifest_path.exists():
        return []

    try:
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    except Exception:
        return []

    all_items: List[Dict[str, object]] = []
    for filename in manifest.get('chunk_files', []):
        path = chunks_dir / str(filename)
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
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
        thread_url = str(normalized_item.get('thread_url', '')).strip()
        if thread_url:
            return thread_url

        title = str(normalized_item.get('title', '')).strip()
        image_links = sorted([str(x) for x in normalized_item.get('image_links', [])])
        video_links = sorted([str(x) for x in normalized_item.get('video_links', [])])
        fingerprint = json.dumps({
            'title': title,
            'image_links': image_links,
            'video_links': video_links,
        }, ensure_ascii=False)
        return fingerprint

    def upsert(item: Dict[str, object]) -> None:
        normalized_item = {
            'title': str(item.get('title', '')),
            'thread_url': _canonicalize_thread_url(str(item.get('thread_url', ''))),
            'image_links': [str(x) for x in item.get('image_links', [])],
            'video_links': [str(x) for x in item.get('video_links', [])],
        }
        key = build_merge_key(normalized_item)
        if not key:
            return

        if key not in merged_map:
            merged_map[key] = normalized_item
            order.append(key)
            return

        current = merged_map[key]
        if not current['title'] and normalized_item['title']:
            current['title'] = normalized_item['title']

        current['image_links'] = list(dict.fromkeys(current['image_links'] + normalized_item['image_links']))
        current['video_links'] = list(dict.fromkeys(current['video_links'] + normalized_item['video_links']))

    for item in existing:
        upsert(item)
    for item in incoming:
        upsert(item)

    return [merged_map[key] for key in order]


# ========== 主程序 ==========

def main():
    """Main entry point"""
    parser = argparse.ArgumentParser(description='TT1069 media index scraper')
    parser.add_argument(
        '--output-dir',
        default=str(PROJECT_DIR / INDEX_DATA_DIR),
        help='JSON output data directory (default: playwright/index_data)',
    )
    args = parser.parse_args()

    load_env()

    output_data_dir = Path(args.output_dir)
    if not output_data_dir.is_absolute():
        output_data_dir = (Path.cwd() / output_data_dir).resolve()
    
    # 獲取憑證
    username = os.environ.get('TT_ACCOUNT', '').strip()
    password = os.environ.get('TT_PASSWORD', '').strip()
    
    if not username or not password:
        print("ERROR: Missing TT_ACCOUNT or TT_PASSWORD in environment", file=sys.stderr)
        sys.exit(1)
    
    print(f"[*] Connecting to {FORUM_BASE_URL}...", file=sys.stderr)
    session = create_session()
    
    print(f"[*] Logging in as {username}...", file=sys.stderr)
    if not login(session, username, password):
        print("ERROR: Login failed. Please check account/password or site restrictions.", file=sys.stderr)
        sys.exit(1)
    
    print("[*] Starting forum-wide media index extraction...", file=sys.stderr)
    results = scrape_forum_media_index(session)

    if not results:
        print("[!] No image/video links found in crawled threads!", file=sys.stderr)
        sys.exit(1)

    run_timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_tt1069')
    
    # 只輸出 JSON（不產生 index.html / assets）
    print(f"[*] Building JSON chunks for {len(results)} media threads...", file=sys.stderr)
    output_dir = write_json_chunks_only(
        results,
        data_dir='.',
        chunk_size=INDEX_CHUNK_SIZE,
        base_dir=output_data_dir,
        chunk_subdir=run_timestamp,
    )

    existing_merged = read_existing_bundle(
        data_dir='.',
        base_dir=output_data_dir,
        chunk_subdir='merged',
    )
    merged_results = merge_dedup_items(existing_merged, results)
    merged_dir = write_json_chunks_only(
        merged_results,
        data_dir='.',
        chunk_size=INDEX_CHUNK_SIZE,
        base_dir=output_data_dir,
        chunk_subdir='merged',
        force_reset=True,
    )

    print(f"[+] Done! Generated JSON data at {output_dir}", file=sys.stderr)
    print(
        f"[+] Merged dataset updated at {merged_dir} (existing={len(existing_merged)}, incoming={len(results)}, merged={len(merged_results)})",
        file=sys.stderr,
    )


if __name__ == '__main__':
    main()
