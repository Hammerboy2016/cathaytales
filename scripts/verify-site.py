#!/usr/bin/env python3
"""Run python3 scripts/verify-site.py after building Cathay Tales. Offline, read-only."""
from collections import Counter, defaultdict
from datetime import date
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import parse_qs, unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
SITE = "https://cathaytales.com"
AD_SCRIPT = "//pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"
MARKER = re.compile(r"\b(?:TBD|TODO|FIXME|coming\s+soon)\b|\{\{\s*[\w.-]+\s*\}\}", re.I)
NOTE = re.compile(r"(?<!\\)\[\^([^\]\s]+)\](:?)")
SKIP = re.compile(r"(?:404|google[0-9a-f]+|bing[0-9a-f]+)\.html", re.I)


def route(path):
    """Public path of a Cloudflare Pages file. Keep directory trailing slashes."""
    if path.endswith("/index.html"):
        return path[:-len("index.html")]
    return path[:-5] if path.endswith(".html") else path


def safe(text):
    # Do not print raw HTML, URLs with query strings, account IDs or ads.txt rows.
    text = re.sub(r"(?i)(?:ca-)?pub-\w+|\b(?:G|GTM|AW)-[A-Z0-9]+|\d{10,}", "[redacted]", text)
    return " ".join(text.split())[:260]


def field(header, name):
    # Site frontmatter uses one-line scalars. Reject missing/ambiguous required keys.
    values = re.findall(r"^" + name + r":[ \t]*(.*)$", header, re.M)
    if not values:
        return None
    if len(values) != 1:
        return ""
    return re.sub(r"\s+#.*$", "", values[0]).strip().strip("'\"")


def read_posts(error):
    posts = {}
    for path in sorted((ROOT / "posts").glob("*.md")):
        label = "posts/" + path.name
        match = re.match(r"\A---[ \t]*\n(.*?)\n---[ \t]*\n(.*)\Z",
                         path.read_text(encoding="utf-8-sig"), re.S)
        if not match:
            error(label, "缺少或无法识别稿件元数据")
            continue
        header, body = match.groups()
        slug = field(header, "slug")
        flag = field(header, "noindex")
        if not slug or not re.fullmatch("[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            error(label, "slug 缺失、重复或格式错误")
            continue
        key = "/posts/" + slug
        if key in posts:
            error(label, "重复 slug " + key)
        if flag is not None and flag.lower() not in ("true", "false"):
            error(label, "noindex 必须是布尔值")
        if MARKER.search(body):
            error(label, "正文存在待填内容")
        refs, defs = Counter(), Counter()
        for note, colon in NOTE.findall(body):
            (defs if colon else refs)[note] += 1
        for note in sorted(set(defs) | set(refs)):
            if defs[note] != 1 or not refs[note]:
                error(label, f"脚注 {note} 定义 {defs[note]} 次，引用 {refs[note]} 次")
        posts[key] = ((flag or "").lower() == "true", refs)
    if not posts:
        error("posts/", "未发现有效稿件")
    return posts


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.titles, self.headings, self.canonicals = [], [], []
        self.schema, self.loaders, self.links, self.visible = [], [], [], []
        self.ids, self.named = Counter(), set()
        self.noindex = self.in_head = False
        self.capture = self.script = None
        self.style = False
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        attr = {k: v or "" for k, v in attrs}
        if attr.get("id"):
            self.ids[attr["id"]] += 1
        if tag == "head":
            self.in_head = True
        elif tag == "title" and self.in_head:
            self.titles.append("")
            self.capture = self.titles
        elif tag == "h1":
            self.headings.append("")
            self.capture = self.headings
        elif tag == "meta" and attr.get("name", "").lower() in ("robots", "googlebot"):
            self.noindex |= bool(re.search(r"\b(noindex|none)\b", attr.get("content", ""), re.I))
        elif tag == "link" and "canonical" in attr.get("rel", "").lower().split():
            self.canonicals.append(attr.get("href", "") if self.in_head else "")
        elif tag in ("a", "area"):
            if attr.get("name"):
                self.named.add(attr["name"])
            if "href" in attr:
                self.links.append((self.getpos()[0], attr["href"].strip()))
        elif tag == "script":
            self.script = attr.get("type", "").split(";")[0].strip().lower()
            if self.script == "application/ld+json":
                self.schema.append("")
            src = attr.get("src", "")
            if src.partition("?")[0] in (AD_SCRIPT, "https:" + AD_SCRIPT, "http:" + AD_SCRIPT):
                self.loaders.append(parse_qs(urlsplit(src).query).get("client", []))
        elif tag == "style":
            self.style = True

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False
        elif tag in ("title", "h1"):
            self.capture = None
        elif tag == "script":
            self.script = None
        elif tag == "style":
            self.style = False

    def handle_data(self, data):
        if self.script == "application/ld+json":
            self.schema[-1] += data
        elif self.script is None and not self.style:
            self.visible.append(data)
            if self.capture is not None:
                self.capture[-1] += data


def reject_constant(_):
    # Python accepts NaN/Infinity by default, but browsers reject them in JSON.
    raise ValueError


def check_schema(key, page, error):
    # Optional on static information pages and directory indexes. Validate every block.
    article = key.startswith(("/posts/", "/essays/", "/classics/")) and not key.endswith("/")
    types = set()
    for number, raw in enumerate(page.schema, 1):
        try:
            obj = json.loads(raw, parse_constant=reject_constant)
            nodes = obj.get("@graph", [obj]) if isinstance(obj, dict) else obj
            if not isinstance(nodes, list) or not nodes:
                raise ValueError
            for node in nodes:
                if not isinstance(node, dict) or not node.get("@type"):
                    raise ValueError
                kinds = node["@type"]
                kinds = [kinds] if isinstance(kinds, str) else kinds
                if not isinstance(kinds, list) or not all(isinstance(k, str) for k in kinds):
                    raise ValueError
                types.update(kinds)
                if "Article" in kinds:
                    if not node.get("headline") or not node.get("author"):
                        error(key, "Article 缺 headline 或 author")
                    date.fromisoformat(node["datePublished"][:10])
                    if key.startswith("/posts/") and node.get("mainEntityOfPage") != SITE + key:
                        error(key, "Article 的 mainEntityOfPage 与页面不符")
        except (ValueError, KeyError, TypeError):
            error(key, f"第 {number} 段 JSON-LD 语法、结构或日期错误")
    if article and "Article" not in types:
        error(key, "缺少 Article 结构化数据")
    if key.startswith("/hubs/") and "CollectionPage" not in types:
        error(key, "缺少 CollectionPage 结构化数据")


def check_links(key, page, pages, files, error):
    refs, backs = Counter(), set()
    for line, href in page.links:
        try:
            url = urlsplit(urljoin(SITE + key, href))
            if url.scheme not in ("http", "https") or url.hostname not in ("cathaytales.com", "www.cathaytales.com"):
                continue
        except ValueError:
            error(key, f"第 {line} 行 URL 无效")
            continue
        path = unquote(url.path) or "/"
        if path.startswith("/cdn-cgi/"):  # Cloudflare injects email protection routes.
            continue
        dest = route(path)
        if dest not in pages:
            if path not in files:
                error(key, f"第 {line} 行缺少内链目标 {path}")
            continue
        frag = unquote(url.fragment.partition(":~:")[0])
        target = pages[dest]
        if frag and frag.lower() != "top" and frag not in target.ids and frag not in target.named:
            error(key, f"第 {line} 行找不到 {dest}#{frag}")
        if dest == key and frag.startswith("fn-"):
            refs[frag[3:]] += 1
        if dest == key and frag.startswith("fnref-"):
            backs.add(frag[6:])
    notes = {i[3:] for i in page.ids if i.startswith("fn-")}
    for note in sorted(notes | set(refs)):
        if note not in notes or not refs[note] or note not in backs:
            error(key, f"脚注 {note} 缺少引用、定义或返回链接")
    return refs


def check_sitemap(pages, error):
    try:
        doc = ET.parse(DIST / "sitemap.xml")
    except (ET.ParseError, OSError):
        error("sitemap.xml", "无法读取或 XML 格式错误")
        return 0
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    urls = Counter((item.findtext(ns + "loc") or "").strip() for item in doc.findall(ns + "url"))
    expected = {SITE + key for key, page in pages.items() if not page.noindex}
    if doc.getroot().tag != ns + "urlset" or not urls:
        error("sitemap.xml", "缺少标准 urlset 或网址")
    for item in doc.findall(ns + "url"):
        loc = item.findtext(ns + "loc") or ""
        key = loc.removeprefix(SITE)
        last = item.findtext(ns + "lastmod")
        try:
            if last is not None:
                date.fromisoformat(last)
            if key.startswith("/posts/") and key in pages:
                node = json.loads(pages[key].schema[0])
                if node.get("dateModified", node["datePublished"]) != last:
                    error(key, "站点地图日期和文章修改或发表时间不一致")
                if last and last < node["datePublished"]:
                    error(key, "修改日期早于发表日期")
        except (IndexError, KeyError, TypeError, ValueError):
            error(key, "无效的站点地图或文章日期")
    for url in sorted(expected | set(urls)):
        if urls[url] != int(url in expected):
            label = url[len(SITE):] if url.startswith(SITE + "/") else "无效或站外地址"
            error("sitemap.xml", f"{label.partition('?')[0]} 实际 {urls[url]} 条，应有 {int(url in expected)} 条")
    return sum(urls.values())


def check_redirects(pages, error):
    """Legacy URLs must lead straight to a live document or a valid section."""
    rules = DIST / "_redirects"
    if not rules.is_file():
        error("_redirects", "缺少历史网址映射")
        return
    seen = set()
    for line in rules.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        parts = line.split()
        if len(parts) != 3:
            error("_redirects", "转向规则字段错误")
            continue
        src, dst, code = parts
        if code == "200!" and src == dst and SKIP.fullmatch(src.lstrip("/")):
            continue
        loc = urlsplit(dst)
        if src in pages or src in seen or code != "301" or not src.startswith("/"):
            error(src, "旧路径重复、覆盖正常内容或非永久跳转")
        if loc.scheme or loc.netloc or loc.path not in pages:
            error(src, "旧路径未直接指向有效本站页面")
        elif loc.fragment and loc.fragment not in pages[loc.path].ids:
            error(src, "目标页缺少锚点")
        seen.add(src)


def read_publishers():
    path = DIST / "ads.txt"
    publishers = set()
    if path.is_file():
        for row in path.read_text(encoding="utf-8-sig").splitlines():
            cols = [s.strip().lower() for s in row.partition("#")[0].split(",")]
            if len(cols) >= 3 and cols[0] == "google.com" and cols[2] == "direct" and re.fullmatch(r"pub-\d{16}", cols[1]):
                publishers.add("ca-" + cols[1])
    return publishers


def main():
    problems = defaultdict(list)

    def error(key, message):
        problems[key].append(message)

    posts = read_posts(error)
    files = {"/" + p.relative_to(DIST).as_posix(): p for p in DIST.rglob("*") if p.is_file()}
    pages = {}
    for path, file in sorted(files.items()):
        if not path.endswith(".html") or SKIP.fullmatch(path[1:]) or path.startswith("/cdn-cgi/"):
            continue
        key = route(path)
        if key in pages:
            error(key, "多个文件共用同一路径")
        text = file.read_text(encoding="utf-8-sig")
        if re.search(r"\{\{\s*[\w.-]+\s*\}\}", text):
            error(key, "存在未替换的模板变量")
        pages[key] = Page(text)
    if "/" not in pages:
        error("dist/", "缺少首页")
    built = {k for k in pages if k.startswith("/posts/") and not k.endswith("/")}
    for key in sorted(built ^ set(posts)):
        error(key, "缺少构建页" if key in posts else "没有对应源稿的构建页")
    publishers = read_publishers()
    if not publishers:
        error("ads.txt", "未找到有效的 Google DIRECT 发布商记录")

    titles = {}
    loaders_ok = 0
    for key, page in pages.items():
        if len(page.titles) != 1 or not page.titles[0].strip():
            error(key, "需要且仅需一个非空 title")
        else:
            title = " ".join(page.titles[0].casefold().split())
            if title in titles:
                error(key, "与 " + titles[title] + " 的标题相同")
            titles[title] = key
        if len(page.headings) != 1 or not page.headings[0].strip():
            error(key, "需要且仅需一个非空 H1")
        if page.canonicals != [SITE + key]:
            error(key, "canonical 缺失、重复或路径不符")
        for ident, count in page.ids.items():
            if count > 1:
                error(key, f"重复 id #{ident} 共 {count} 次")
        visible = " ".join(page.visible)
        if MARKER.search(visible) or NOTE.search(visible):
            error(key, "正文有待填内容或未渲染脚注")
        check_schema(key, page, error)
        refs = check_links(key, page, pages, files, error)
        if key in posts:
            flag, expected_refs = posts[key]
            if flag != page.noindex:
                error(key, "稿件与生成页 noindex 不一致")
            if refs != expected_refs:
                error(key, "脚注引用与稿件不符，请检查构建结果")
        if key in built:
            if len(page.loaders) != 1:
                error(key, f"AdSense 加载器应有 1 个，实际 {len(page.loaders)} 个")
            elif len(page.loaders[0]) != 1 or page.loaders[0][0] not in publishers:
                error(key, "AdSense 加载器标识与 ads.txt 不符")
            else:
                loaders_ok += 1

    check_redirects(pages, error)
    entries = check_sitemap(pages, error)
    count = sum(map(len, problems.values()))
    print(f"稿件 {len(posts)}，故事页 {len(built)}，普通页 {len(pages)}，"
          f"noindex {sum(p.noindex for p in pages.values())}，站点地图 {entries} 条")
    print(f"JSON-LD 覆盖 {sum(bool(p.schema) for p in pages.values())}/{len(pages)} 页"
          "（目录与说明页可选），故事页广告脚本匹配 "
          f"{loaders_ok}/{len(built)}。静态检查无法证明广告展示或审核状态。")
    for key, issues in sorted(problems.items()):
        print(safe(key))
        for issue in issues:
            print("  - " + safe(issue))
    print(f"验收失败，共 {count} 项问题" if count else "本地静态验收通过")
    return int(bool(count))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, UnicodeError, ValueError) as exc:
        print("验收中断，请检查公开输入文件的可读性与格式", type(exc).__name__, file=sys.stderr)
        sys.exit(2)
