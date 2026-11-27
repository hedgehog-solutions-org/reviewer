"""The local time, as the app writes it."""
import time


class SystemClock:
    def today(self) -> str:
        """YYYY-MM-DD, for createdAt / updatedAt."""
        return time.strftime("%Y-%m-%d")

    def stamp(self) -> str:
        """YYYYMMDD-HHMMSS, for the names of backups."""
        return time.strftime("%Y%m%d-%H%M%S")
