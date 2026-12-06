"""The page and its assets: the built page's index.html at "/", and the files under its
assets/ at /assets/…, of the kinds a page loads. Nothing else of the folder is served."""
from pathlib import Path


def web_folder(module: Path) -> Path:
    """The built page for this module's file: in a checkout (the repository has package.json)
    the Vite build, build/web; in the built app, web/ beside the bundled package."""
    repository = module.parents[4]
    if (repository / "package.json").is_file():
        return repository / "build" / "web"
    return module.parents[3] / "web"


WEB = web_folder(Path(__file__).resolve())
ASSET_TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".woff2": "font/woff2",
}
FONTS = {".ttf", ".otf", ".woff2"}
PAGE_TYPE = "text/html; charset=utf-8"
NOT_BUILT = "the page is not built: run `npm run build` (or `make web`)"


class StaticFiles:
    def __init__(self, web_root: Path = WEB):
        self.web_root = Path(web_root)
        self.assets = self.web_root / "assets"

    def page(self, theme: str) -> bytes | None:
        """The page, already in the theme, so that it does not flash in another; None while it
        is not built."""
        try:
            page = (self.web_root / "index.html").read_bytes()
        except FileNotFoundError:
            return None
        return page.replace(b"{{theme}}", theme.encode())

    def asset(self, parts: list[str]) -> tuple[bytes, str, str] | None:
        """(body, content type, cache) of the asset at the decoded path `parts` under
        assets/, or None when there is no such asset or the path tries to leave the folder."""
        if not parts or any(not part or part.startswith(".") or set(part) & set("/\\:") for part in parts):
            return None
        path = self.assets.joinpath(*parts)
        suffix = path.suffix.lower()
        if suffix not in ASSET_TYPES:
            return None
        try:
            path = path.resolve()
            path.relative_to(self.assets.resolve())
        except (OSError, RuntimeError, ValueError):
            return None
        if not path.is_file():
            return None
        return path.read_bytes(), ASSET_TYPES[suffix], "max-age=86400" if suffix in FONTS else "no-store"
