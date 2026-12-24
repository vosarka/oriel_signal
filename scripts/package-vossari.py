"""Build separate private staging editions from the reviewed source archive."""
import hashlib
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_DEFLATED

source = Path(sys.argv[1])
if hashlib.sha256(source.read_bytes()).hexdigest() != "38eded447c062b8176b3293468db27319c42655db9aa58a5da840afbe37e6f9e":
    raise SystemExit("Unreviewed source archive. Verify contents before changing the digest.")

editions = {
    "cosmichronica": ["Cosmichronica-Vos-Arkana.pdf"],
    "journal": [
        "The-Field-Journal/Start-Here.pdf",
        "The-Field-Journal/The-Field-Journal-Collector-144p.pdf",
        "The-Field-Journal/The-Field-Journal-Print-144p.pdf",
    ],
}
target = Path.home() / ".local/share/oriel-private/vossari" / sys.argv[2]
if not sys.argv[2].isalnum() or not target.resolve().is_relative_to(Path.home().resolve()) or target.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
    raise SystemExit("Choose a fresh alphanumeric release identifier outside the checkout.")
target.mkdir(parents=True, mode=0o700)
with ZipFile(source) as archive:
    for slug, names in editions.items():
        dest = target / (slug + ".zip")
        with ZipFile(dest, "x", ZIP_DEFLATED) as out:
            for name in names:
                out.writestr(Path(name).name, archive.read(name))
        with ZipFile(dest) as check:
            if check.namelist() != [Path(n).name for n in names] or any(
                check.read(Path(n).name) != archive.read(n) for n in names
            ):
                raise SystemExit("Private package verification failed")
        print(slug, hashlib.sha256(dest.read_bytes()).hexdigest())
