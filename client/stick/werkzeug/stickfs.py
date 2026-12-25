#!/usr/bin/env python3
"""Nachgebauter USB-Stick zum Testen: reicht einen Ordner per FUSE durch und erzwingt die Grenzen von FAT32 oder exFAT.

Aufruf: stickfs.py <fat32|exfat> <ordner> <einhängepunkt> <MiB> [steuerordner]
Im Steuerordner schaltet eine leere Datei `ro` auf Schreibschutz und `weg` auf „abgezogen“.
Braucht fusepy (`pip install fusepy`) und fusermount, aber kein root.
"""
import errno
import os
import sys
import threading
from fuse import FUSE, FuseOSError, Operations

ART, QUELLE, PUNKT, MIB = sys.argv[1], os.path.realpath(sys.argv[2]), sys.argv[3], int(sys.argv[4])
STEUER = sys.argv[5] if len(sys.argv) > 5 else None
FAT = ART == "fat32"
BLOCK = 32768 if FAT else 131072
GROESSTE = 2**32 - 1
VERBOTEN = set('"*:<>?|\\')


def belegt(n):
    return (n + BLOCK - 1) // BLOCK * BLOCK


class Stick(Operations):
    def __init__(self):
        self.sperre = threading.RLock()
        self.voll = MIB << 20
        self.benutzt = sum(
            belegt(os.path.getsize(os.path.join(o, d))) for o, _, l in os.walk(QUELLE) for d in l
        )

    def __call__(self, op, pfad, *args):
        if STEUER and os.path.exists(os.path.join(STEUER, "weg")):
            raise FuseOSError(errno.EIO)
        with self.sperre:
            try:
                return super().__call__(op, pfad, *args)
            except FuseOSError:
                raise
            except OSError as e:
                raise FuseOSError(e.errno)

    def schreibend(self):
        if STEUER and os.path.exists(os.path.join(STEUER, "ro")):
            raise FuseOSError(errno.EROFS)

    def echt(self, pfad, neu=False):
        """Groß und klein zählt nicht; behalten wird die Schreibweise beim Anlegen."""
        ort = QUELLE
        teile = [t for t in pfad.split("/") if t]
        for i, t in enumerate(teile):
            ziel = os.path.join(ort, t)
            if not os.path.lexists(ziel):
                try:
                    gleich = [n for n in os.listdir(ort) if n.lower() == t.lower()]
                except (NotADirectoryError, FileNotFoundError):
                    gleich = []
                if gleich:
                    ziel = os.path.join(ort, gleich[0])
                elif neu and i == len(teile) - 1:
                    if VERBOTEN & set(t) or t.endswith((".", " ")) or any(ord(c) < 32 for c in t):
                        raise FuseOSError(errno.EINVAL)
            ort = ziel
        return ort

    def wachsen(self, alt, neu):
        if neu > GROESSTE and FAT:
            raise FuseOSError(errno.EFBIG)
        mehr = belegt(neu) - belegt(alt)
        if mehr > 0 and self.benutzt + mehr > self.voll:
            raise FuseOSError(errno.ENOSPC)
        self.benutzt += mehr

    def getattr(self, pfad, fh=None):
        s = os.lstat(self.echt(pfad))
        ordner = s.st_mode & 0o170000 == 0o040000
        # udisks hängt FAT mit `showexec` ein: Nur diese Endungen sind ausführbar.
        lauf = ordner or not FAT or pfad.lower().endswith((".exe", ".com", ".bat"))
        zeit = s.st_mtime // 2 * 2 if FAT else s.st_mtime
        return dict(
            st_mode=(0o040000 if ordner else 0o100000) | (0o755 if lauf else 0o644),
            st_nlink=1, st_size=s.st_size, st_ino=s.st_ino, st_blocks=belegt(s.st_size) // 512,
            st_uid=os.getuid(), st_gid=os.getgid(), st_mtime=zeit, st_atime=zeit, st_ctime=zeit,
        )

    def access(self, pfad, art):
        if art & os.W_OK:
            self.schreibend()
        if art & os.X_OK and not self.getattr(pfad)["st_mode"] & 0o111:
            raise FuseOSError(errno.EACCES)

    def readdir(self, pfad, fh):
        return [".", ".."] + os.listdir(self.echt(pfad))

    def statfs(self, pfad):
        frei = (self.voll - self.benutzt) // BLOCK
        return dict(f_bsize=BLOCK, f_frsize=BLOCK, f_blocks=self.voll // BLOCK, f_bfree=frei, f_bavail=frei, f_namemax=255)

    def symlink(self, *_):
        raise FuseOSError(errno.EPERM)

    link = symlink

    def chmod(self, *_):
        return 0  # wie der Kernel: stillschweigend ohne Wirkung

    def chown(self, *_):
        raise FuseOSError(errno.EPERM)

    def mkdir(self, pfad, _):
        self.schreibend()
        os.mkdir(self.echt(pfad, True))

    def rmdir(self, pfad):
        self.schreibend()
        os.rmdir(self.echt(pfad))

    def unlink(self, pfad):
        self.schreibend()
        p = self.echt(pfad)
        self.benutzt -= belegt(os.path.getsize(p))
        os.unlink(p)

    def rename(self, von, nach):
        self.schreibend()
        v, n = self.echt(von), self.echt(nach, True)
        if os.path.isfile(n) and not os.path.samefile(v, n):
            self.benutzt -= belegt(os.path.getsize(n))
        # `echt` findet die alte Schreibweise; umbenannt wird auf die neue.
        neu = os.path.join(os.path.dirname(n), os.path.basename(nach))
        if n != neu and os.path.exists(n) and not os.path.samefile(v, n):
            os.unlink(n)
        os.rename(v, neu)

    def utimens(self, pfad, zeiten=None):
        self.schreibend()
        os.utime(self.echt(pfad), zeiten)

    def create(self, pfad, _, fi=None):
        self.schreibend()
        return os.open(self.echt(pfad, True), os.O_RDWR | os.O_CREAT, 0o644)

    def open(self, pfad, art):
        if art & (os.O_WRONLY | os.O_RDWR):
            self.schreibend()
            return os.open(self.echt(pfad), os.O_RDWR)
        return os.open(self.echt(pfad), os.O_RDONLY)

    def read(self, pfad, n, ab, fh):
        return os.pread(fh, n, ab)

    def write(self, pfad, daten, ab, fh):
        self.schreibend()
        alt = os.fstat(fh).st_size
        self.wachsen(alt, max(alt, ab + len(daten)))
        return os.pwrite(fh, daten, ab)

    def truncate(self, pfad, n, fh=None):
        self.schreibend()
        p = self.echt(pfad)
        self.wachsen(os.path.getsize(p), n)
        os.truncate(p, n)

    def release(self, pfad, fh):
        os.close(fh)

    def fsync(self, *_):
        return 0


FUSE(Stick(), PUNKT, foreground=True, nothreads=False, fsname=f"stick-{ART}", big_writes=True, attr_timeout=0, entry_timeout=0)
