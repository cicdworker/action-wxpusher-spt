"""Check an explicit Markdown reading list in the current Git commit. Python 3.9+."""
import re
import subprocess
import sys


INDEX = "docs/README.md"
START = "<!-- docs-check:start -->"
STOP = "<!-- docs-check:end -->"
LIMIT = 256 * 1024
ENTRY = re.compile(
    r"- \[[^\[\]\r\n]{1,160}\]\((?:\./)?"
    r"((?:[\w-][\w.-]*/)*[\w-][\w.-]*\.md)\)"
)


def inspect(text, files):
    """Return line numbers only. Do not open targets, interpret markup or follow URLs."""
    if len(text.encode("utf-8")) > LIMIT:
        raise ValueError("Index exceeds 256 KiB")
    lines = [line.strip() for line in text.splitlines()]
    if lines.count(START) != 1 or lines.count(STOP) != 1:
        raise ValueError("Expected exactly one pair of markers")
    begin, end = lines.index(START), lines.index(STOP)
    broken = []
    count = 0
    for i in range(begin + 1, end):
        if not lines[i]:
            continue
        link = ENTRY.fullmatch(lines[i])
        if not link or len(link[1]) > 512:
            raise ValueError(f"Unsupported item at line {i + 1}")
        count += 1
        if ("docs/" + link[1]).encode("utf-8") not in files:
            broken.append(i + 1)
    if not 1 <= count <= 500:
        raise ValueError("Expected 1 to 500 items inside the markers")
    return count, broken


def tracked(raw):
    """Limit candidates to regular Git blobs. Exclude symlinks and submodules."""
    files = set()
    for item in raw.split(b"\0"):
        if item:
            header, filename = item.split(b"\t", 1)
            if header.split()[0] in (b"100644", b"100755"):
                files.add(filename)
    return files


def git(*args):
    return subprocess.run(
        ["git", *args], check=True, capture_output=True, timeout=30
    ).stdout


def main():
    try:
        files = tracked(git("ls-tree", "-rz", "HEAD", "--", "docs/"))
        if INDEX.encode() not in files:
            raise ValueError("Missing regular docs/README.md")
        if int(git("cat-file", "-s", "HEAD:" + INDEX)) > LIMIT:
            raise ValueError("Index exceeds 256 KiB")
        text = git("cat-file", "blob", "HEAD:" + INDEX).decode("utf-8")
        count, broken = inspect(text, files)
    except (OSError, subprocess.SubprocessError, UnicodeError):
        print("Cannot inspect local HEAD. Check Git, checkout and UTF-8.", file=sys.stderr)
        return 2
    except ValueError as error:
        print("Check setup:", error, file=sys.stderr)
        return 2
    print(f"Entries: {count}. Missing regular targets: {len(broken)}.")
    if broken:
        print("docs/README.md lines:", ", ".join(map(str, broken)))
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
