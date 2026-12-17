"""What the page can ask of the app window, as window.pywebview.api, and what the window
tells the page: a folder dropped on it, the close button. Restarting into a new version is
the window's too: it closes as the close button closes it."""
import json
import threading
import webbrowser
from pathlib import Path

import webview
from webview.dom import DOMEventHandler

HOME_SIZE = (1000, 600)     # the home screen: about 125 x 35 characters of text
# Reviewing, scan and transcript side by side: these shares of the screen's width and height.
REVIEW_WIDTH_SHARE = 0.95
REVIEW_HEIGHT_SHARE = 0.85
ANSWER_TIMEOUT = 3.0  # seconds the page has to say it heard the close button


class Bridge:
    def __init__(self, updating=None):
        self._updating = updating  # application/updating.py's Updating, or None
        self._window = None
        self._may_close = False
        self._asked = False
        self._answered = threading.Event()
        self._mode = "home"
        self._review_size = None

    def _attach(self, window):
        self._window = window
        window.events.closing += self._on_closing
        window.events.loaded += self._on_loaded

    def pick_folder(self):
        """The system's folder dialog: the chosen path, or None."""
        chosen = self._window.create_file_dialog(webview.FileDialog.FOLDER)
        return str(chosen[0]) if chosen else None

    def open_url(self, url):
        """A link of the page, opened in the person's browser: the window itself shows only
        the app's page. Only a web address is opened, never a file or another program."""
        if isinstance(url, str) and url.startswith(("https://", "http://")):
            webbrowser.open(url)

    def set_mode(self, mode):
        """The page went to its home screen (a small window) or to reviewing (a large one:
        of the size it had the last time, or at first its shares of the screen's width and height).
        The window keeps its centre."""
        if mode not in ("home", "review") or mode == self._mode:
            return
        window = self._window
        if self._mode == "review":
            self._review_size = (window.width, window.height)
        self._mode = mode
        try:
            screen = next((s for s in webview.screens
                           if s.x <= window.x + window.width / 2 < s.x + s.width), webview.screens[0])
            share = (int(screen.width * REVIEW_WIDTH_SHARE),
                     int(screen.height * REVIEW_HEIGHT_SHARE))
            width, height = HOME_SIZE if mode == "home" else self._review_size or share
            width, height = min(width, screen.width), min(height, screen.height - 40)
            x = window.x + (window.width - width) // 2
            y = window.y + (window.height - height) // 2
            x = max(screen.x, min(x, screen.x + screen.width - width))
            y = max(screen.y, min(y, screen.y + screen.height - height))
            window.resize(width, height)
            window.move(x, y)
        except Exception:  # sizing is a nicety: never let it break opening a folder
            pass

    def restart(self):
        """The new version is ready and the person wants it, and the page has saved what it had
        (it asks its own leave check first, as for the close button): the window closes, and the
        app replaces itself as it ends (app.py). False, and nothing happens, when no update is
        ready; the page then still offers to restart."""
        if self._updating is None or not self._updating.restart():
            return False
        self.close_now()
        return True

    def close_now(self):
        """The page has saved what there was to save: close the window."""
        self._answered.set()
        self._may_close = True
        # A moment later, so that this call can first hand its result back to the page.
        timer = threading.Timer(0.1, self._window.destroy)
        timer.daemon = True
        timer.start()

    def close_pending(self):
        """The page has heard the close request and is saving, or asking the person about
        an edit it could not save: wait for it, however long the disk takes."""
        self._answered.set()

    def _on_loaded(self):
        """Take over what is dropped on the window: a page is not told the paths of dropped
        files, the app is. Without this a dropped file would also replace the page."""
        events = self._window.dom.document.events
        ignore = DOMEventHandler(lambda event: None, True, True)
        events.dragenter += ignore
        events.dragover += DOMEventHandler(lambda event: None, True, True, debounce=500)
        events.drop += DOMEventHandler(self._on_drop, True, True)

    def _on_drop(self, event):
        """A folder dropped on the home screen is opened; a dropped file opens its folder."""
        files = (event.get("dataTransfer") or {}).get("files") or []
        paths = [f.get("pywebviewFullPath") for f in files if f.get("pywebviewFullPath")]
        if not paths:
            return
        path = Path(paths[0])
        if path.is_file():
            path = path.parent
        self._window.evaluate_js(f"window.reviewerDropped({json.dumps(str(path))})")

    def _on_closing(self):
        """The close button or Quit. The window stays until the page has saved the value
        being edited; a page that does not react must not keep the app open for ever."""
        if self._may_close:
            return True
        if not self._asked:
            self._asked = True
            self._answered.clear()
            threading.Thread(target=self._ask_page, daemon=True).start()
        return False

    def _ask_page(self):
        try:
            self._window.evaluate_js("window.reviewerRequestClose()")
            answered = self._answered.wait(ANSWER_TIMEOUT)
        except Exception:
            answered = False
        self._asked = False
        if not answered:
            self.close_now()
