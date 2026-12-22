import os

LINE = "Needs Improvement: waters me in panics, apologises to the soil, and calls my survival 'teamwork' — I have begun leaning, professionally, toward the neighbour's window."

def main():
    out = os.environ.get("MAKEFUN_OUTPUT_DIR") or "/output"
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "entry.txt")
    with open(path, "w", encoding="utf-8") as f:
        f.write(LINE)
    os.chmod(path, 0o644)

if __name__ == "__main__":
    main()
