"""The app's version: shown on the home screen and written into the built app."""
VERSION = "1.2.0"

# The highest version of the Genealogical Document Spec this version of the app reads and
# writes, as MAJOR.MINOR. The app opens every document of this major version or an
# earlier one (a later minor only adds keys, which are kept). A document of a later major
# version is never opened or changed: its structure is not known here. Raise this in the
# release that learns the next version.
SPEC = "1.0"
