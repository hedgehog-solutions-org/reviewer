"""The local server behind the page. Listens on this machine only."""
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from reviewer.application.accounts import Accounts
from reviewer.application.downloads import Downloads
from reviewer.application.local_search import LocalSearch
from reviewer.application.repository_messages import RepositoryMessages
from reviewer.application.session import Session
from reviewer.application.syncing import Syncing
from reviewer.application.updating import Updating
from reviewer.interfaces.http.api import Api
from reviewer.interfaces.http.handler import Handler
from reviewer.interfaces.http.local_api import LocalApi
from reviewer.interfaces.http.messages_api import MessagesApi
from reviewer.interfaces.http.repositories_api import RepositoriesApi
from reviewer.interfaces.http.static import WEB, StaticFiles
from reviewer.interfaces.http.sync_api import SyncApi
from reviewer.interfaces.http.update_api import UpdateApi


def make_server(session: Session, port: int, web_root: Path = WEB,
                accounts: Accounts | None = None, syncing: Syncing | None = None,
                downloads: Downloads | None = None, messages: RepositoryMessages | None = None,
                updating: Updating | None = None, local: LocalSearch | None = None) -> ThreadingHTTPServer:
    """A server for `session` on 127.0.0.1:`port` (0: any free port), not yet serving.
    `accounts` are the repositories the page may use, `syncing` the pulling and pushing of the
    open folder's books (composition.build_syncing), `downloads` the searching and downloading
    of repositories' books (composition.build_downloads, with the same lock), `messages` the reading of
    their messages to everyone (composition.build_messages), `updating` the app's updates
    (composition.build_updating; without it the page is told of none), `local` the searching of the
    books on this computer (composition.build_local_search, with the same lock). Its handler class holds the lock every
    change is made under: the one `syncing` reads and writes the books' files under."""
    lock = syncing.lock if syncing is not None else threading.Lock()
    repositories = RepositoriesApi(accounts, downloads) if accounts else None
    sync = SyncApi(syncing) if syncing is not None else None
    messages_api = MessagesApi(messages) if messages is not None else None
    update = UpdateApi(updating) if updating is not None else None
    local_api = LocalApi(local) if local is not None else None
    handler = type("ReviewHandler", (Handler,), {
        "api": Api(session, lock, repositories, sync, messages_api, update, local_api), "static": StaticFiles(web_root), "lock": lock})
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    server.daemon_threads = True
    return server
