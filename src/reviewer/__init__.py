"""Reviewer: review machine transcripts of archive books against their scans.

The package is layered, and imports only point inwards:

    domain/          the rules of a transcript, its review marks and the preferences; no I/O
    application/     the use cases (the library of books, the session, the settings), written
                     against the ports in application/ports.py
    infrastructure/  the ports' file-system adapters and the clock
    interfaces/      the ways in: HTTP for the page, the desktop window, the command line
    composition.py   wires the adapters into the use cases
    vendor/          code copied from elsewhere, not edited here
"""
