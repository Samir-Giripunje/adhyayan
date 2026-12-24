"""One terminal: a pseudo-terminal with a shell in it, joined to the app by plain pipes (bridge/terminal.mjs).

    python3 -I term.py COLS ROWS SHELL [ARG...]        (the folder to work in is our own current folder)

stdin takes frames: one letter, four bytes of length (big end first), that many bytes.
    i  what was typed            r  "COLS ROWS"
stdout gives what the terminal shows, byte for byte. stderr's first line is "pid N", the shell's.
We end when the shell ends, with its exit code. When stdin closes (the tab was closed, or the app is gone, however it
went) everything on the terminal is hung up and then ended.
"""
import os
import struct
import sys

HELD = 256 * 1024  # what we keep while the app is not taking it; then the program waits, as in any terminal


def frames(buf):
    """Whole frames out of buf (a bytearray), leaving the rest."""
    while len(buf) >= 5:
        n = struct.unpack(">I", buf[1:5])[0]
        if len(buf) < 5 + n:
            return
        kind, data = bytes(buf[:1]), bytes(buf[5:5 + n])
        del buf[:5 + n]
        yield kind, data


def unix(cols, rows, argv):
    import fcntl
    import pty
    import select
    import signal
    import termios
    import time

    def size(fd, c, r):
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", max(1, r), max(1, c), 0, 0))

    pid, fd = pty.fork()
    if pid == 0:
        # Python ignores these two; a shell and what it starts must not inherit that.
        signal.signal(signal.SIGPIPE, signal.SIG_DFL)
        if hasattr(signal, "SIGXFSZ"):
            signal.signal(signal.SIGXFSZ, signal.SIG_DFL)
        # The other side gives the terminal its size, and may already have given it a newer one (the page has fitted it):
        # the shell only waits until there is one, and never sets it back to the first.
        for _ in range(200):
            if any(fcntl.ioctl(0, termios.TIOCGWINSZ, b"\0" * 8)):
                break
            time.sleep(0.005)
        try:
            os.execv(argv[0], argv)
        except OSError as e:
            os.write(2, f"The shell {argv[0]} could not start: {e}\r\n".encode())
            os._exit(127)
    size(fd, cols, rows)
    os.write(2, f"pid {pid}\n".encode())
    for f in (0, 1, fd):
        os.set_blocking(f, False)
    typed, shown, control = bytearray(), bytearray(), bytearray()
    status = None

    def hang_up():
        groups = {pid}
        try:
            groups.add(os.tcgetpgrp(fd))
        except OSError:
            pass
        for how in (signal.SIGHUP, signal.SIGKILL):
            for g in groups:
                if g > 1:
                    try:
                        os.killpg(g, how)
                    except OSError:
                        pass
            time.sleep(0.3)

    while True:
        readers = [0] + ([fd] if len(shown) < HELD else [])
        writers = ([1] if shown else []) + ([fd] if typed else [])
        ready, can, _ = select.select(readers, writers, [], 0.2)
        if 0 in ready:
            chunk = os.read(0, 65536)
            if not chunk:
                hang_up()
                return 0
            control += chunk
            for kind, data in frames(control):
                if kind == b"i":
                    typed += data
                elif kind == b"r":
                    c, r = data.split()
                    size(fd, int(c), int(r))
        if fd in can and typed:
            try:
                del typed[:os.write(fd, typed[:1024])]
            except BlockingIOError:
                pass
            except OSError:
                typed.clear()
        closed = False
        if fd in ready:
            try:
                chunk = os.read(fd, 65536)
                closed = not chunk
                shown += chunk
            except BlockingIOError:
                pass
            except OSError:  # Linux says EIO when the last program on the terminal has gone
                closed = True
        if 1 in can and shown:
            try:
                del shown[:os.write(1, shown[:65536])]
            except BlockingIOError:
                pass
            except OSError:
                hang_up()
                return 0
        if status is None:
            done, st = os.waitpid(pid, os.WNOHANG)
            if done:
                status = os.waitstatus_to_exitcode(st)
        # the shell has ended and nothing more is waiting: something it left behind may hold the terminal open
        if closed or (status is not None and fd not in ready and len(shown) < HELD):
            break
    if status is None:
        status = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
    os.set_blocking(1, True)
    while shown:
        try:
            del shown[:os.write(1, shown)]
        except OSError:
            break
    return status if status >= 0 else 128 - status


def windows(cols, rows, argv):
    """The same over ConPTY (Windows 10 1809 and later). NOT YET TRIED ON A WINDOWS COMPUTER."""
    import ctypes
    import subprocess
    import threading
    from ctypes import wintypes as w

    k = ctypes.WinDLL("kernel32", use_last_error=True)
    HPCON = w.HANDLE

    class COORD(ctypes.Structure):
        _fields_ = [("X", w.SHORT), ("Y", w.SHORT)]

    class STARTUPINFO(ctypes.Structure):
        _fields_ = [("cb", w.DWORD), ("lpReserved", w.LPWSTR), ("lpDesktop", w.LPWSTR), ("lpTitle", w.LPWSTR),
                    ("dwX", w.DWORD), ("dwY", w.DWORD), ("dwXSize", w.DWORD), ("dwYSize", w.DWORD),
                    ("dwXCountChars", w.DWORD), ("dwYCountChars", w.DWORD), ("dwFillAttribute", w.DWORD),
                    ("dwFlags", w.DWORD), ("wShowWindow", w.WORD), ("cbReserved2", w.WORD),
                    ("lpReserved2", ctypes.c_void_p), ("hStdInput", w.HANDLE), ("hStdOutput", w.HANDLE),
                    ("hStdError", w.HANDLE)]

    class STARTUPINFOEX(ctypes.Structure):
        _fields_ = [("StartupInfo", STARTUPINFO), ("lpAttributeList", ctypes.c_void_p)]

    class PROCESS_INFORMATION(ctypes.Structure):
        _fields_ = [("hProcess", w.HANDLE), ("hThread", w.HANDLE), ("dwProcessId", w.DWORD), ("dwThreadId", w.DWORD)]

    k.CreatePipe.argtypes = [ctypes.POINTER(w.HANDLE), ctypes.POINTER(w.HANDLE), ctypes.c_void_p, w.DWORD]
    k.CreatePseudoConsole.argtypes = [COORD, w.HANDLE, w.HANDLE, w.DWORD, ctypes.POINTER(HPCON)]
    k.CreatePseudoConsole.restype = ctypes.HRESULT
    k.ResizePseudoConsole.argtypes = [HPCON, COORD]
    k.ClosePseudoConsole.argtypes = [HPCON]
    k.InitializeProcThreadAttributeList.argtypes = [ctypes.c_void_p, w.DWORD, w.DWORD, ctypes.POINTER(ctypes.c_size_t)]
    k.UpdateProcThreadAttribute.argtypes = [ctypes.c_void_p, w.DWORD, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_void_p]
    k.CreateProcessW.argtypes = [w.LPCWSTR, w.LPWSTR, ctypes.c_void_p, ctypes.c_void_p, w.BOOL, w.DWORD, ctypes.c_void_p, w.LPCWSTR, ctypes.c_void_p, ctypes.c_void_p]
    k.ReadFile.argtypes = [w.HANDLE, ctypes.c_void_p, w.DWORD, ctypes.POINTER(w.DWORD), ctypes.c_void_p]
    k.WriteFile.argtypes = [w.HANDLE, ctypes.c_void_p, w.DWORD, ctypes.POINTER(w.DWORD), ctypes.c_void_p]
    k.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
    k.GetExitCodeProcess.argtypes = [w.HANDLE, ctypes.POINTER(w.DWORD)]
    k.TerminateProcess.argtypes = [w.HANDLE, w.UINT]
    k.CloseHandle.argtypes = [w.HANDLE]

    def check(ok):
        if not ok:
            raise ctypes.WinError(ctypes.get_last_error())

    in_read, in_write, out_read, out_write = w.HANDLE(), w.HANDLE(), w.HANDLE(), w.HANDLE()
    check(k.CreatePipe(ctypes.byref(in_read), ctypes.byref(in_write), None, 0))
    check(k.CreatePipe(ctypes.byref(out_read), ctypes.byref(out_write), None, 0))
    console = HPCON()
    k.CreatePseudoConsole(COORD(cols, rows), in_read, out_write, 0, ctypes.byref(console))
    k.CloseHandle(in_read)
    k.CloseHandle(out_write)

    size = ctypes.c_size_t()
    k.InitializeProcThreadAttributeList(None, 1, 0, ctypes.byref(size))
    attrs = ctypes.create_string_buffer(size.value)
    check(k.InitializeProcThreadAttributeList(attrs, 1, 0, ctypes.byref(size)))
    check(k.UpdateProcThreadAttribute(attrs, 0, 0x00020016, console, ctypes.sizeof(HPCON), None, None))
    si = STARTUPINFOEX()
    si.StartupInfo.cb = ctypes.sizeof(si)
    si.StartupInfo.dwFlags = 0x100  # STARTF_USESTDHANDLES, with none: take the console's, not our pipes
    si.lpAttributeList = ctypes.cast(attrs, ctypes.c_void_p)
    pi = PROCESS_INFORMATION()
    line = ctypes.create_unicode_buffer(subprocess.list2cmdline(argv))
    check(k.CreateProcessW(None, line, None, None, False, 0x00080000, None, os.getcwd(), ctypes.byref(si), ctypes.byref(pi)))
    os.write(2, f"pid {pi.dwProcessId}\n".encode())

    def give():
        buf, n = ctypes.create_string_buffer(65536), w.DWORD()
        while k.ReadFile(out_read, buf, len(buf), ctypes.byref(n), None) and n.value:
            data = buf.raw[:n.value]
            while data:
                data = data[os.write(1, data):]

    def take():
        control = bytearray()
        n = w.DWORD()
        while True:
            chunk = os.read(0, 65536)
            if not chunk:
                k.TerminateProcess(pi.hProcess, 1)
                return
            control.extend(chunk)
            for kind, data in frames(control):
                if kind == b"i":
                    k.WriteFile(in_write, data, len(data), ctypes.byref(n), None)
                elif kind == b"r":
                    c, r = data.split()
                    k.ResizePseudoConsole(console, COORD(int(c), int(r)))

    out = threading.Thread(target=give, daemon=True)
    out.start()
    threading.Thread(target=take, daemon=True).start()
    k.WaitForSingleObject(pi.hProcess, 0xFFFFFFFF)
    code = w.DWORD()
    k.GetExitCodeProcess(pi.hProcess, ctypes.byref(code))
    k.ClosePseudoConsole(console)  # flushes what is left, then ends the reading thread
    out.join(2)
    return code.value & 0xFF


if __name__ == "__main__":
    run = windows if sys.platform == "win32" else unix
    code = run(int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:])
    sys.stdout.flush()
    os._exit(code)
