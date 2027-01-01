"""Public read-only MCP tools. Arguments never select a host or executable."""
import json
import re

import requests
from mcp.server.fastmcp import FastMCP

server = FastMCP("Public sources")
HEADERS = {"User-Agent": "DataFabric/1.0 (MCP; https://git.66bit.ru/urfu2026/datafabrick)",
           "Accept": "application/json"}


def fetch(url, params):
    with requests.get(url, params=params, headers=HEADERS, timeout=(5, 28),
                      allow_redirects=False, stream=True) as response:
        response.raise_for_status()
        data = bytearray()
        for block in response.iter_content(65536):
            data.extend(block)
            if len(data) > 5_000_000:
                raise ValueError("Source response too large")
        return json.loads(data)


@server.tool()
def search(query: str, language: str) -> list[dict]:
    """Full-text search on Wikipedia. Use a short public query and two-letter language."""
    if not re.fullmatch("[a-z]{2}", language) or not 1 <= len(query) <= 200:
        raise ValueError("Invalid search")
    host = f"https://{language}.wikipedia.org"
    result = fetch(host + "/w/api.php", {
        "action": "query", "generator": "search", "gsrsearch": query, "gsrlimit": 6,
        "prop": "extracts", "explaintext": 1, "exintro": 1, "exlimit": 6,
        "format": "json", "formatversion": 2})
    pages = result.get("query", {}).get("pages", [])
    return [{"url": f'{host}/?curid={page["pageid"]}',
             "text": page["title"] + "\n" + page.get("extract", "")[:1800]}
            for page in sorted(pages, key=lambda p:p["index"])]


@server.tool()
def features(area: str, tag: str, value: str, language: str, limit: int) -> list[dict]:
    """Search geographic objects by OpenStreetMap tag and named area. Return source tags."""
    if not (1 <= limit <= 500 and re.fullmatch(r"[a-z]{2}", language)
            and re.fullmatch(r"[\w .(),-]{1,100}", area)
            and all(re.fullmatch(r"[a-zA-Z0-9_:-]{1,64}", arg) for arg in (tag, value))):
        raise ValueError("Invalid query")
    page = fetch(f"https://{language}.wikipedia.org/w/api.php", {
        "action":"query", "titles":area, "prop":"pageprops", "redirects":1,
        "ppprop":"wikibase_item|disambiguation", "format":"json", "formatversion":2,
    })["query"]["pages"][0]
    props = page.get("pageprops", {})
    qid = props.get("wikibase_item", "")
    if "disambiguation" in props or not re.fullmatch(r"Q[0-9]+", qid):
        return []
    query = (f'[out:json][timeout:25];area["wikidata"="{qid}"]->.a;.a out count;'
             f'nwr["{tag}"="{value}"](area.a);out center {limit};')
    data = fetch("https://overpass-api.de/api/interpreter", {"data": query})
    if data.get("remark"):
        raise ValueError("Incomplete response")
    if data["elements"][0]["tags"].get("total") != "1":
        return []
    rows = []
    for element in data["elements"][1:limit+1]:
        point = element.get("center", element)
        fields = dict(element.get("tags", {}))
        for key in ("lat", "lon"):
            if key in point:
                fields[key] = str(point[key])
        rows.append({"fields": fields,
                     "url": f'https://www.openstreetmap.org/{element["type"]}/{element["id"]}'})
    return rows


if __name__ == "__main__":
    server.run(transport="stdio")
